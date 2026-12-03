# Sections 7–8: Database Schema & Duplicate-Lead Detection Rules

---

## 7. Proposed Database Tables and Relationships

### Official vs. Proposed Database Design
- **Official Company Requirement**: Design a relational schema with proper relationships, foreign keys, constraints, migrations, pipeline stages with history, and seed data.
- **Proposed Implementation Decision**: Use **4 normalized PostgreSQL tables** managed by **Prisma ORM** with integer primary keys (`SERIAL` / `autoincrement()`) for beginner-friendly debugging and clean REST URLs.

### Entity-Relationship (ER) Diagram

> Note: When submitting Stage 1, you can export this Mermaid diagram to PNG/SVG (or generate one via a Prisma ER generator / dbdiagram.io) for the required **ER diagram image** deliverable.

```mermaid
erDiagram
    USERS ||--o{ LEADS : "assigned_to (0..N)"
    USERS ||--o{ LEADS : "created_by (0..N)"
    USERS ||--o{ ENQUIRIES : "submitted_by (0..N)"
    USERS ||--o{ LEAD_STAGE_HISTORY : "changed_by (0..N)"
    LEADS ||--|{ ENQUIRIES : "has enquiries (1..N)"
    LEADS ||--|{ LEAD_STAGE_HISTORY : "has stage history (1..N)"

    USERS {
        int id PK
        string name
        string email UK
        string password_hash
        enum role "ADMIN | SALES_STAFF"
        boolean is_active
        datetime created_at
        datetime updated_at
    }

    LEADS {
        int id PK
        string full_name
        string phone "nullable"
        string normalized_phone UK "nullable"
        string email "nullable"
        string normalized_email UK "nullable"
        enum primary_source "WEBSITE | PHONE | WHATSAPP | STORE_VISIT"
        enum current_stage "NEW | CONTACTED | INTERESTED | NEGOTIATION | WON | LOST"
        int assigned_to_id FK "nullable"
        int created_by_id FK "nullable"
        datetime created_at
        datetime updated_at
    }

    ENQUIRIES {
        int id PK
        int lead_id FK
        enum source "WEBSITE | PHONE | WHATSAPP | STORE_VISIT"
        string message
        int submitted_by_id FK "nullable"
        datetime created_at
    }

    LEAD_STAGE_HISTORY {
        int id PK
        int lead_id FK
        enum from_stage "nullable"
        enum to_stage
        int changed_by_id FK "nullable"
        string note "nullable"
        datetime changed_at
    }
```

### Table-by-Table Breakdown

#### 1. `users`
Stores staff accounts (`ADMIN` and `SALES_STAFF`). Public customers do **not** have user accounts.
- `id`: Primary key (`Int`, auto-increment).
- `name`: Full name of the staff member.
- `email`: Unique lowercase login email (`UNIQUE`, `NOT NULL`).
- `password_hash`: `bcrypt`-hashed password (`NOT NULL`).
- `role`: Enum (`ADMIN`, `SALES_STAFF`).
- `is_active`: Boolean (`default: true`). Used to disable ex-employees without breaking foreign-key history.
- `created_at`, `updated_at`: Timestamps.

#### 2. `leads`
Represents **one unique customer lead** (deduplicated).
- `id`: Primary key (`Int`, auto-increment).
- `full_name`: Customer's display name (`NOT NULL`).
- `phone`: Original phone number if provided (`NULL` allowed if email is present).
- `normalized_phone`: Cleaned phone string used for deduplication (`UNIQUE`, `NULL` allowed if email is present).
- `email`: Original email if provided (`NULL` allowed).
- `normalized_email`: Lowercase trimmed email (`UNIQUE`, `NULL` allowed). *In PostgreSQL, multiple `NULL` values do not conflict on a `UNIQUE` index, which lets us keep email optional while still guaranteeing uniqueness when provided.*
- **Database `CHECK` Constraint (`leads_at_least_one_contact_chk`)**: Because Prisma schema syntax does not natively declare SQL `CHECK` constraints, the initial SQL migration explicitly adds:
  ```sql
  ALTER TABLE "leads"
  ADD CONSTRAINT "leads_at_least_one_contact_chk"
  CHECK (
    NULLIF(BTRIM("normalized_phone"), '') IS NOT NULL
    OR NULLIF(BTRIM("normalized_email"), '') IS NOT NULL
  );
  ```
  This guarantees at the PostgreSQL level that every `Lead` row has at least one non-empty normalized contact identifier (`normalized_phone` or `normalized_email`).
- `primary_source`: First channel where this customer reached out (`WEBSITE`, `PHONE`, `WHATSAPP`, `STORE_VISIT`).
- `current_stage`: Current pipeline stage (`NEW`, `CONTACTED`, `INTERESTED`, `NEGOTIATION`, `WON`, `LOST`, default `NEW`).
- `assigned_to_id`: Optional foreign key to `users.id` (`ON DELETE SET NULL`). `NULL` when submitted by a public customer until an Admin assigns it.
- `created_by_id`: Optional foreign key to `users.id` (`ON DELETE SET NULL`). `NULL` for public website submissions.
- `created_at`, `updated_at`: Timestamps.

#### 3. `enquiries`
Stores **every individual enquiry message/visit** linked to a `Lead`.
- Why a separate table? Because if a customer calls on Monday and messages on WhatsApp on Wednesday, we must **not** create two `Lead` rows—but we still want to keep both messages and both sources!
- `id`: Primary key.
- `lead_id`: Foreign key to `leads.id` (`ON DELETE CASCADE`, `NOT NULL`).
- `source`: Channel for this specific enquiry (`WEBSITE`, `PHONE`, `WHATSAPP`, `STORE_VISIT`).
- `message`: Enquiry notes or customer request text (`NOT NULL`).
- `submitted_by_id`: Foreign key to `users.id` (`NULL` if submitted via public website).
- `created_at`: Timestamp.

#### 4. `lead_stage_history`
Immutable audit trail of every pipeline movement.
- `id`: Primary key.
- `lead_id`: Foreign key to `leads.id` (`ON DELETE CASCADE`, `NOT NULL`).
- `from_stage`: Previous stage (`NULL` when the lead is first created in `NEW`).
- `to_stage`: New stage (`NOT NULL`).
- `changed_by_id`: Foreign key to `users.id` (`NULL` for initial `NEW` entry from public website).
- `note`: Optional reason or comment (e.g., `"Customer requested weekly vegetable delivery quote"`).
- `changed_at`: Timestamp (`default: now()`).

### Indexes (For Fast Queries)
- `leads.normalized_phone` (Unique Index)
- `leads.normalized_email` (Unique Index)
- `leads.assigned_to_id` (Index — speeds up Sales Staff "my leads" queries)
- `leads.current_stage` (Index — speeds up pipeline filtering)
- `enquiries.lead_id` (Index)
- `lead_stage_history.lead_id` (Index)

---

## 8. Proposed Duplicate-Lead Detection Rules

### Why Deduplication Matters
Customers often contact the supermarket in slightly different ways:
- Website form: `+91 98765-43210` and `Priya.Sharma@Gmail.com`
- Phone call next day: `9876543210` and `priya.sharma@gmail.com`

If we compared strings directly without normalization, the database would treat these as two different people.

### Step 1: Data Normalization Rules [Proposed]

1. **Phone Normalization (`normalizePhone(rawPhone)`)**:
   - Trim leading/trailing spaces.
   - Remove all spaces, hyphens (`-`), parentheses `()`, and dots (`.`).
   - Keep only digits (and a leading `+` if present, or standardize to digits-only if your supermarket operates in a single country).
   - **Recommended simple deterministic rule**:
     - Strip all non-digit characters (e.g., `"+91 98765-43210"` -> `"919876543210"`, `"(987) 654-3210"` -> `"9876543210"`).
     - If a default country code (e.g., `91` or `1`) is configured via `DEFAULT_COUNTRY_CODE` and the number has 10 local digits, prepend the country code—or if stripping leading `0` leaves 10 digits, prepend `DEFAULT_COUNTRY_CODE`.
     - Validate that the normalized phone has between **10 and 15 digits**; otherwise reject with `400 Bad Request`.
     - *Example*: `"098765-43210"`, `"98765 43210"`, and `"+91 9876543210"` all normalize to `"919876543210"`.

2. **Email Normalization (`normalizeEmail(rawEmail)`)**:
   - If `rawEmail` is missing, `null`, or blank (`""` / `"   "`), store `null` (do **not** store `""`, so PostgreSQL unique constraint allows multiple leads without email).
   - Otherwise, `rawEmail.trim().toLowerCase()`.
   - Validate format with Zod `.email()`.

### Step 2: Matching & Conflict Decision Matrix [Proposed]

When an enquiry arrives with `(normalizedPhone, normalizedEmail)`:

| Case | Match Found in `leads`? | System Action |
| :--- | :--- | :--- |
| **1. Completely New** | Neither `normalizedPhone` nor `normalizedEmail` exists. | Create a new `Lead` (`currentStage = 'NEW'`), create the first `Enquiry` row, and create the initial `LeadStageHistory` row (`fromStage: null, toStage: 'NEW'`). |
| **2. Exact Phone or Email Match** | Matches **one** existing `Lead` (by phone, by email, or both pointing to the same `Lead`). | **Duplicate detected!** Do **not** create a new `Lead`. Create a new `Enquiry` row linked to that existing `Lead`. If the existing `Lead` had `normalizedEmail = null` and the new request provides an email not used by anyone else, enrich `email` and `normalizedEmail` on the existing `Lead`. |
| **3. Cross-Lead Conflict (Approved Mandatory Rule)** | `normalizedPhone` matches **Lead A**, while `normalizedEmail` matches a **different Lead B** (`Lead A.id !== Lead B.id`). | **Do NOT automatically merge Lead A and Lead B**, and do **not** attach the enquiry to either lead blindly. Reject the conflicting submission safely with **`409 Conflict`** and a generic, non-revealing message that **never exposes existing customer information** (no lead IDs, names, emails, phone numbers, or assigned staff details). |

### Cross-Lead Conflict Handling (Zero PII Exposure Rule)
If an incoming request provides a `normalizedPhone` that matches **Lead A** and a `normalizedEmail` that matches a **different Lead B**:
1. **No Auto-Merge**: The system **must never** automatically merge Lead A and Lead B or overwrite either lead's contact fields.
2. **Staff API (`POST /api/leads`)**:
   - Returns **`409 Conflict`** with a safe message:
     ```json
     {
       "success": false,
       "code": "LEAD_CONTACT_CONFLICT",
       "message": "The provided phone number and email match two different existing records. Leads were not merged; please verify the customer's details or contact an administrator."
     }
     ```
   - **Why no IDs or names?** Even an authenticated `SALES_STAFF` member might not have permission to view Lead A or Lead B, so returning lead IDs, names, or assigned staff would leak unauthorized customer information.
3. **Public Enquiry API (`POST /api/public/enquiries`)**:
   - Returns **`409 Conflict`** (or logs internally for manual review without modifying either lead) with a completely neutral message that does **not** confirm which field matched or reveal any existing customer data:
     ```json
     {
       "success": false,
       "message": "We could not process your enquiry with these contact details. Please contact our store team directly for assistance."
     }
     ```
   - Neither Lead A nor Lead B is modified, and zero existing customer PII is exposed.

### Step 3: API Response Behavior on Duplicate Detection [Proposed]
- **Internal Staff API (`POST /api/leads`)**:
  - Returns **`200 OK`** (instead of `201 Created`) with:
    ```json
    {
      "success": true,
      "isDuplicate": true,
      "message": "Duplicate lead detected. Enquiry added to existing lead.",
      "data": { "lead": { ... }, "enquiry": { ... } }
    }
    ```
  - **Special RBAC Case**: What if `Sales Staff A` logs an enquiry for a customer whose existing `Lead` is assigned to `Sales Staff B`?
    - The enquiry is safely recorded under the existing lead, and the API returns `{ isDuplicate: true, message: "Existing lead found (assigned to another staff member). Enquiry has been logged." }` **without** returning `Lead`'s private details if `Sales Staff A` does not have permission to view it.
- **Public Enquiry API (`POST /api/public/enquiries`)**:
  - **Privacy Rule**: Always returns **`201 Created`** (or `200 OK`) with a generic confirmation:
    ```json
    {
      "success": true,
      "message": "Thank you! Your enquiry has been received. Our team will contact you soon."
    }
    ```
  - Why? Returning `"This phone number already exists in our CRM"` on a public unauthenticated form would let strangers probe whether someone is a customer (**account/lead enumeration vulnerability**).

### Step 4: Handling Concurrent Requests Safely [Official Requirement]
Suppose two browser tabs or two staff members submit the exact same customer phone number at the exact same millisecond:
1. Both requests might run `SELECT` before either has finished `INSERT`.
2. Both think "no duplicate exists" and try to `INSERT` into `leads`.
3. **Database Protection**: PostgreSQL has `UNIQUE` constraints on `leads.normalized_phone` and `leads.normalized_email`. Only **one** `INSERT` can succeed.
4. **Application Recovery**:
   - The second transaction fails with Prisma error code **`P2002`** (Unique constraint failed).
   - Our service catches `P2002`, re-runs the lookup inside a clean query/transaction, finds the winning `Lead` just created by Request 1, and attaches Request 2's `Enquiry` to it!
   - Result: **Zero duplicate `Lead` rows** and **zero lost enquiries**, even under parallel load—which we will explicitly verify with a `Promise.all` Supertest concurrency test!
