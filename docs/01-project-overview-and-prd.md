# Sections 1–4: Project Overview, PRD, Functional & Non-Functional Requirements

---

## 1. Project Overview

### What Was Built
The **FreshMart Retail Lead & CRM Management System** is a Stage 1 CRM platform built for a neighbourhood supermarket chain (**FreshMart Neighbourhood Supermarket**).

Supermarket branches receive daily customer enquiries for weekly home delivery, bulk family/event orders, and corporate pantry supply across four channels:
1. **Website** (unauthenticated public enquiry form)
2. **Phone calls** (logged by staff)
3. **WhatsApp** (logged manually by staff)
4. **Physical store visits** (walk-in enquiries logged by staff)

### Official Requirements vs. Final Implementation

| Category | Scope & Decisions Implemented |
| :--- | :--- |
| **Internship Task Requirements (Stage 1)** | - Multi-source lead capture (`WEBSITE`, `PHONE`, `WHATSAPP`, `STORE_VISIT`).<br>- Relational PostgreSQL schema, 3 Prisma SQL migrations, and idempotent seed script.<br>- Authenticated Express REST API with Zod input validation.<br>- Documented duplicate-lead normalization, conflict protection, and concurrency safety.<br>- Sales pipeline stages (`NEW`..`LOST`) with immutable `lead_stage_history`.<br>- Strict role-based access control (`ADMIN`, `SALES_STAFF`, `Public`).<br>- Automated Jest + Supertest suite and full-stack E2E verification.<br>- Next.js public pages rendered with SSR (`/`) and SSG (`/enquiry`) for SEO. |
| **Additional Usability & Security Enhancements (Phases 7–7.3)** | - Next.js BFF authentication proxy storing HS256 JWTs in `HttpOnly` cookies with double-submit CSRF tokens (`crm_csrf`).<br>- Safe **Staff soft deletion** (`deletedAt`, `deletedById`, automatic lead unassignment, preserved email uniqueness).<br>- Admin **Customer soft deletion** (`DELETE /api/leads/:id`) preserving audit/enquiry history and automatic **Returning Customer restoration** upon repeat public enquiry.<br>- **Role-based notification system** (`notifications` table, visibility-aware 30s polling `NotificationBell`, per-user unread enquiry indicators, and dynamic access-loss redaction).<br>- Native Express and Next.js HTTP security headers without unnecessary external libraries. |
| **Out of Scope (Unchanged)** | Real WhatsApp Business API/telephony webhooks, outbound SMTP/WebSocket servers, payments/inventory, AI scoring, Docker/Redis multi-instance clustering, and production cloud deployment. |

---

## 2. Product Requirements Document (PRD)

### 2.1 Problem Statement
Tracking customer enquiries in notebooks or spreadsheets creates duplicate customer leads, lost follow-up messages across channels, unclear ownership, and zero pipeline conversion visibility.

### 2.2 Goals Achieved
1. Centralized all leads, enquiries, stage history, staff accounts, and alerts in PostgreSQL.
2. Eliminated duplicate leads via phone/email normalization, unique database indexes, and row-level locking.
3. Tracked every lead across six pipeline stages with an immutable audit history.
4. Enforced server-side RBAC boundaries across Admin, Sales Staff, and Public Website roles.
5. Enabled immediate awareness of repeat public enquiries and staff updates via role-scoped in-app notifications.

### 2.3 Target Personas
1. **Public Customer**: Submits an enquiry on `/` or `/enquiry` without creating an account.
2. **Sales Staff (`SALES_STAFF`)**: Captures phone/WhatsApp/store enquiries, manages follow-ups and pipeline stage transitions on assigned leads, and receives assignment/repeat-enquiry alerts for those leads.
3. **Admin (`ADMIN`)**: Oversees all active leads and pipeline counts, assigns/reassigns staff, manages staff lifecycle (create, activate/deactivate, safe soft-delete), removes customer leads safely, and monitors store-wide activity alerts.

---

## 3. Functional Requirements

### FR-1: Authentication & Staff Account Management
- **FR-1.1**: Staff authenticate with email and password (`POST /api/auth/login` wrapped by Next.js `POST /api/session/login`); verified against `bcrypt` hashes (`cost = 10`) and signed HS256 JWT (`1d` default expiry).
- **FR-1.2**: On every authenticated API request, middleware re-checks database state (`isActive === true`, `deletedAt === null`, and role consistency), rejecting deactivated or removed staff immediately (`403`).
- **FR-1.3**: Admins can create staff (`POST /api/users`), list/filter staff (`GET /api/users`), update name/role/active state (`PATCH /api/users/:id`), and soft-remove staff (`DELETE /api/users/:id`) while protecting against self-lockout or removing the last active Admin.

### FR-2: Multi-Source Lead Capture
- **FR-2.1**: Public customers submit enquiries (`POST /api/public/enquiries`) forced to `source = WEBSITE`, requiring `fullName`, `message`, and at least one contact (`phone` or `email`).
- **FR-2.2**: Authenticated `ADMIN` and `SALES_STAFF` record enquiries via `WEBSITE`, `PHONE`, `WHATSAPP`, or `STORE_VISIT` (`POST /api/leads` and `POST /api/leads/:id/enquiries`).
- **FR-2.3**: All request bodies, route params, and query strings are validated with Zod (`backend/src/validators/`).

### FR-3: Duplicate-Lead Detection, Conflict Protection & Restoration
- **FR-3.1**: Phone numbers and emails are normalized deterministically before lookup (`backend/src/utils/normalize.js`).
- **FR-3.2**: Matching an existing active lead logs a new row in `enquiries`, updates `lastEnquiryAt`, and enriches a previously null email when non-conflicting—without creating duplicate `leads` rows or letting unauthorized users modify existing contact details.
- **FR-3.3**: Cross-lead conflicts (phone matches Lead A, email matches Lead B) never auto-merge and return `409 Conflict` with zero PII leakage.
- **FR-3.4**: Concurrent duplicate requests serialize safely via PostgreSQL unique constraints, `SELECT ... FOR UPDATE`, and `P2002` retry handling.
- **FR-3.5**: Public enquiries matching a soft-deleted customer restore that lead cleanly as `NEW` and `Unassigned`, preserve `deletedById`/`lastRemovedAt` + historical enquiries/history, log a restoration history entry, and alert active Admins.

### FR-4: Lead Assignment & Role Scoping
- **FR-4.1**: `ADMIN` views all active leads, filters by stage/source/search/assignee, assigns/reassigns/unassigns leads (`PATCH /api/leads/:id/assign`), and soft-removes leads (`DELETE /api/leads/:id`).
- **FR-4.2**: `SALES_STAFF` views and edits only leads where `assignedToId === req.user.id` and `deletedAt === null`; new leads created by Sales Staff auto-assign to self.

### FR-5: Sales Pipeline & Immutable Stage History
- **FR-5.1**: New and restored leads enter at `NEW`.
- **FR-5.2**: Permitted users transition stages across `NEW`, `CONTACTED`, `INTERESTED`, `NEGOTIATION`, `WON`, and `LOST` (`PATCH /api/leads/:id/stage`); same-stage transitions are rejected (`400`).
- **FR-5.3**: Every initial creation, transition, soft removal, and restoration appends an immutable `lead_stage_history` audit entry.

### FR-6: Role-Based Notifications & Read State
- **FR-6.1**: Persistent `notifications` table tracks unread/read alerts per recipient using `(userId, eventKey)` deduplication.
- **FR-6.2**: Opening a lead marks that user's unread public-enquiry notifications for that lead read without clearing other users' unread counts or altering pipeline stage.
- **FR-6.3**: Historical notifications dynamically redact customer names and remove lead links (`canAccessLead: false`) if the user loses access via reassignment or customer deletion.

### FR-7: Public SEO Rendering
- **FR-7.1**: `/` uses Next.js Server-Side Rendering (`export const dynamic = 'force-dynamic'`), and `/enquiry` uses Next.js Static Site Generation (`○ Static`), both delivering full HTML and `<title>`/`<meta name="description">` metadata; `/login` and `/dashboard/*` are marked `noindex` in `robots.js` and metadata.

---

## 4. Non-Functional Requirements

| Category | Implemented Control |
| :--- | :--- |
| **Authentication & Session Security** | HS256 JWT (`issuer`/`audience` checked) stored in `HttpOnly`, `SameSite=Lax` cookie (`crm_session`); double-submit `crm_csrf` verified via `crypto.timingSafeEqual` + `Origin`/`Host` validation. |
| **HTTP & API Hardening** | Native Express and Next.js security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-*`, `Content-Security-Policy`, `x-powered-by` disabled); `cors` pinned to `CORS_ORIGIN`; endpoint rate limits on login (`15/15m`) and public enquiries (`20/15m`). |
| **SQLi, XSS & Error Safety** | Parameterized Prisma ORM queries and tagged `$queryRaw` template literals (`0` unsafe raw SQL queries); React escaping with `0` `dangerouslySetInnerHTML`/`innerHTML` sinks; centralized error handler omits stack traces. |
| **Concurrency & Audit Integrity** | Atomic `prisma.$transaction()` wrapping multi-table mutations and PostgreSQL row locking (`FOR UPDATE`). |
| **Testability & Verification** | 10 Jest suites (61 tests, `95.00%` statements / `100%` functions) + 7-check full-stack E2E script (`scripts/e2e-verify.js`) running exclusively against `retail_crm_test`. |
