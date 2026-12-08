# Sections 7–8: Database Schema, Migrations, Deduplication & Restoration Rules

---

## 7. Database Schema and Relationships

### Entity-Relationship Diagram

![FreshMart PostgreSQL ER Diagram](./diagrams/ER-Diagram.png)

*(Editable sources: [`ER-Diagram.svg`](./diagrams/ER-Diagram.svg) · [`ER-Diagram.mmd`](./diagrams/ER-Diagram.mmd))*

PostgreSQL (`17.x`) manages **5 normalized tables** via Prisma ORM (`6.19.3`, schema at [backend/prisma/schema.prisma](../backend/prisma/schema.prisma)) across three sequential SQL migrations:
1. `20261202085101_init` — Initial `users`, `leads`, `enquiries`, `lead_stage_history` tables, enums, indexes, and `leads_at_least_one_contact_chk`.
2. `20261208103129_add_user_soft_delete` — Added `deleted_at`, `deleted_by_id`, index `users_deleted_at_idx`, and self-referencing FK on `users`.
3. `20261208113731_add_customer_removal_and_notifications` — Added `NotificationType` enum, `notifications` table + composite/dedup indexes, soft-delete/restoration/sorting fields on `leads`, `leads_deleted_at_last_enquiry_at_id_idx`, and `last_enquiry_at` backfill.

---

### Table-by-Table Specification

#### 1. `users`
Stores staff login accounts (`ADMIN` and `SALES_STAFF`). Public customers never create user accounts.
- `id`: `SERIAL` primary key.
- `name`: Display name (`NOT NULL`).
- `email`: Lowercase login identifier (`UNIQUE`, `NOT NULL`). Reserved permanently even after soft deletion to prevent email impersonation.
- `password_hash`: `bcrypt` hash (`cost = 10`). Never selected or returned in API responses.
- `role`: `UserRole` enum (`ADMIN` | `SALES_STAFF`, default `SALES_STAFF`).
- `is_active`: Boolean (`default: true`). Deactivated staff cannot log in or use existing tokens.
- `deleted_at`, `deleted_by_id`: Nullable staff soft-delete audit columns (self-FK `users.id ON DELETE SET NULL`).
- `created_at`, `updated_at`: Timestamps.

#### 2. `leads`
Represents one unique, deduplicated customer record.
- `id`: `SERIAL` primary key.
- `full_name`: Customer display name (`NOT NULL`).
- `phone`, `normalized_phone`: Optional contact phone (`normalized_phone` `UNIQUE` nullable).
- `email`, `normalized_email`: Optional contact email (`normalized_email` `UNIQUE` nullable; PostgreSQL allows multiple `NULL`s).
- **Database `CHECK` Constraint (`leads_at_least_one_contact_chk`)**:
  ```sql
  CHECK (
    NULLIF(BTRIM("normalized_phone"), '') IS NOT NULL
    OR NULLIF(BTRIM("normalized_email"), '') IS NOT NULL
  )
  ```
- `primary_source`: `LeadSource` enum (`WEBSITE` | `PHONE` | `WHATSAPP` | `STORE_VISIT`).
- `current_stage`: `PipelineStage` enum (`NEW` | `CONTACTED` | `INTERESTED` | `NEGOTIATION` | `WON` | `LOST`, default `NEW`).
- `assigned_to_id`: Nullable FK to `users.id` (`ON DELETE SET NULL`). Automatically cleared on staff or customer soft removal.
- `created_by_id`: Nullable FK to `users.id` (`NULL` for public website leads).
- `deleted_at`, `deleted_by_id`, `last_removed_at`, `restored_at`: Soft-delete and returning-customer audit timestamps/attribution (`deleted_by_id` and `last_removed_at` remain preserved when a customer is restored).
- `last_enquiry_at`: Timestamp (`NOT NULL`, updated on every public enquiry or staff follow-up) powering Latest Enquiry Sorting (`last_enquiry_at DESC, id DESC`).
- **Indexes**: `leads_normalized_phone_key` (Unique), `leads_normalized_email_key` (Unique), `leads_assigned_to_id_idx`, `leads_current_stage_idx`, `leads_deleted_at_last_enquiry_at_id_idx`.

#### 3. `enquiries`
Stores every individual enquiry submission or follow-up linked to a `Lead`.
- `id`: `SERIAL` primary key.
- `lead_id`: FK to `leads.id` (`ON DELETE CASCADE`, `NOT NULL`).
- `source`: `LeadSource` enum (`WEBSITE`, `PHONE`, `WHATSAPP`, `STORE_VISIT`).
- `message`: Enquiry text (`NOT NULL`).
- `submitted_by_id`: Nullable FK to `users.id` (`ON DELETE SET NULL`, `NULL` for public enquiries).
- `created_at`: Timestamp.

#### 4. `lead_stage_history`
Immutable audit trail of pipeline transitions, removals, and restorations.
- `id`: `SERIAL` primary key.
- `lead_id`: FK to `leads.id` (`ON DELETE CASCADE`, `NOT NULL`).
- `from_stage`: Nullable `PipelineStage` (`NULL` on initial creation).
- `to_stage`: `PipelineStage` (`NOT NULL`).
- `changed_by_id`: Nullable FK to `users.id` (`ON DELETE SET NULL`).
- `note`: Optional change description.
- `changed_at`: Timestamp.

#### 5. `notifications`
Persistent per-user notifications with read state and event deduplication.
- `id`: `SERIAL` primary key.
- `user_id`: FK to `users.id` (`ON DELETE CASCADE`, `NOT NULL`).
- `type`: `NotificationType` enum (`NEW_CUSTOMER_ENQUIRY`, `REPEAT_CUSTOMER_ENQUIRY`, `RETURNING_CUSTOMER`, `SALES_STATUS_UPDATED`, `FOLLOW_UP_ADDED`, `LEAD_ASSIGNED`, `LEAD_REASSIGNED`, `LEAD_UNASSIGNED`, `CUSTOMER_REMOVED`).
- `title`, `message`: Display content (server redacts customer identifiers on read if access was lost).
- `lead_id`, `enquiry_id`: Nullable FKs (`ON DELETE SET NULL`).
- `event_key`: Nullable string paired with `@@unique([userId, eventKey])` to guarantee idempotent notification writes.
- `is_read`, `read_at`, `created_at`: Per-recipient read tracking.
- **Indexes**: `(user_id, is_read, created_at DESC)`, `(user_id, lead_id, is_read)`, `(lead_id)`, `UNIQUE(user_id, event_key)`.

---

## 8. Duplicate-Lead Detection, Concurrency & Restoration Rules

### Step 1: Deterministic Normalization (`backend/src/utils/normalize.js`)
1. **`normalizePhone(rawPhone)`**:
   - Returns `null` if omitted or whitespace.
   - Strips spaces, hyphens (`-`), parentheses `()`, and dots (`.`). Validates optional leading `+` followed by digits only.
   - Strips leading local `0` on 11-digit inputs without `+`.
   - Prepends `DEFAULT_COUNTRY_CODE` (default `91`) on 10-digit local numbers without `+`.
   - Rejects all-zero inputs or lengths outside `10–15` digits with `400 Bad Request`.
2. **`normalizeEmail(rawEmail)`**:
   - Converts omitted/blank email strings to `null` (preserving `NULL` uniqueness semantics).
   - Trims, lowercases, and validates via Zod `.email()`.

### Step 2: Matching & Conflict Decision Matrix

| Scenario | Database Condition | System Action |
| :--- | :--- | :--- |
| **1. New Active Lead** | Neither `normalizedPhone` nor `normalizedEmail` exists. | Inserts `Lead` (`NEW`), first `Enquiry`, initial `LeadStageHistory` (`null -> NEW`), and `NEW_CUSTOMER_ENQUIRY` notification (if public). Returns `201`. |
| **2. Repeat Active Enquiry** | Phone and/or email match **one** active `Lead` (`deletedAt === null`). | Locks row (`FOR UPDATE`), appends new `Enquiry`, updates `lastEnquiryAt`, safely fills missing `email` if unused elsewhere (public callers cannot overwrite existing contact identifiers), and sends `REPEAT_CUSTOMER_ENQUIRY` or `FOLLOW_UP_ADDED`. |
| **3. Cross-Lead Conflict** | `normalizedPhone` matches **Lead A** while `normalizedEmail` matches **Lead B** (`A.id !== B.id`). | Never merges leads or modifies records. Returns **`409 Conflict`** (`LEAD_CONTACT_CONFLICT` for staff; neutral message for public) with **zero PII**. |
| **4. Returning Removed Customer** | Match finds a soft-deleted `Lead` (`deletedAt !== null`). | If **public submission**: restores `deletedAt: null`, sets `restoredAt`, resets `currentStage: 'NEW'` and `assignedToId: null`, preserves historical `deletedById`/`lastRemovedAt`, keeps all old enquiries + appends new `Enquiry`, logs `prevStage -> NEW` restoration in `lead_stage_history`, and sends `RETURNING_CUSTOMER` to active Admins.<br>If **staff submission**: rejected cleanly with `409 Conflict`. |

### Step 3: Concurrency & Enumeration Protection
- **Row-Level Locking + `P2002` Recovery**: `captureLeadOrEnquiry()` wraps operations in `prisma.$transaction()`, locks matched rows with `SELECT ... FOR UPDATE`, and catches PostgreSQL unique violations (`P2002`) up to 3 attempts so simultaneous requests (`Promise.all`) create **1** `Lead` and attach every `Enquiry`.
- **Public Privacy Guarantee**: `POST /api/public/enquiries` always returns a generic `201 Created` message (`"Thank you! Your enquiry has been received. Our team will contact you soon."`) with zero `leadId` or `isDuplicate` disclosure.
