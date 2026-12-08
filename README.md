# FreshMart Retail Lead & CRM Management System

A full-stack **Retail Lead & CRM Management System** built for **FreshMart Neighbourhood Supermarket** (**Internship Task: Lead & CRM Backend — Retail, Stage 1**). It centralizes multi-channel customer enquiries, prevents duplicate customer leads under concurrent load, tracks pipeline stages with an immutable audit trail, enforces role-based access control, supports safe staff and customer soft deletion with returning-customer restoration, and delivers role-scoped in-app notifications.

---

## Business Problem & Solution

### Problem
When neighbourhood supermarket branches record bulk grocery, weekly delivery, catering, or store-visit enquiries across notebooks, spreadsheets, and personal chats:
- **Duplicate records** are created whenever a customer contacts the store via different phone formats or channels (website vs. WhatsApp vs. phone).
- **Follow-ups are missed** because unassigned enquiries and new messages lack ownership, unread tracking, and alerting.
- **Managers lack pipeline visibility** and cannot verify how enquiries convert from initial request to closed sale.

### Solution
- **Centralized Multi-Source Capture**: Captures enquiries from public website forms (`WEBSITE`) and internal staff channels (`WEBSITE`, `PHONE`, `WHATSAPP`, `STORE_VISIT`).
- **Deterministic Deduplication & Concurrency Safety**: Normalizes phones (`normalizePhone`) and emails (`normalizeEmail`), preserves a single `leads` record per customer using PostgreSQL unique constraints, `SELECT ... FOR UPDATE`, and `P2002` recovery, and stores every message cleanly under `enquiries`.
- **Pipeline Auditability**: Tracks every lead across six stages (`NEW`, `CONTACTED`, `INTERESTED`, `NEGOTIATION`, `WON`, `LOST`) with immutable `lead_stage_history` entries.
- **Role-Based Access & Notifications**: Enforces strict separation between `ADMIN` and `SALES_STAFF`, delivers role-scoped alerts with automatic privacy redaction when access changes, and protects sessions via a Next.js BFF (`HttpOnly` JWT cookies + double-submit CSRF tokens).

---

## Project Objectives

1. Deliver a clean, relational PostgreSQL + Prisma data model with SQL migrations and idempotent demo seeding.
2. Provide an authenticated, Zod-validated Express 5 REST API with explicit RBAC and ownership enforcement.
3. Implement documented duplicate-lead rules, cross-lead conflict protection (`409 Conflict` without leaking customer PII), soft deletion, and returning-customer restoration.
4. Render SEO-ready public storefront (`/` via **SSR**) and customer enquiry (`/enquiry` via **SSG**) pages in Next.js 16 alongside a clean green-and-white internal CRM dashboard.
5. Verify correctness through automated unit/integration tests (`Jest + Supertest`), full-stack end-to-end checks, and documented security reviews.

---

## Main Features

- **Public Storefront & Self-Service Enquiry Form**: Server-rendered homepage (`/`) and statically generated enquiry page (`/enquiry`) requiring no customer login, returning privacy-safe confirmation responses.
- **Multi-Source Internal Lead Capture**: Authenticated staff log enquiries from `WEBSITE`, `PHONE`, `WHATSAPP`, and `STORE_VISIT` sources directly from the dashboard.
- **Smart Deduplication & Conflict Guard**: Merges repeat enquiries into the existing customer lead, updates `lastEnquiryAt` for latest-activity sorting, enriches missing email safely, and blocks cross-lead phone/email collisions (`409`).
- **6-Stage Sales Pipeline & Audit Trail**: Atomic pipeline transitions (`NEW` -> `CONTACTED` -> `INTERESTED` -> `NEGOTIATION` -> `WON` / `LOST`) recorded in `lead_stage_history` with previous/new stage, actor, optional note, and timestamp.
- **Admin & Sales Staff Roles**: Admin oversees all leads, staff accounts, assignments, and customer removal; Sales Staff see and update only leads assigned to them.
- **Safe Soft Deletion & Returning Customer Restoration**:
  - **Staff soft removal (`DELETE /api/users/:id`)**: Deactivates removed staff, sets `deletedAt`/`deletedById`, preserves email uniqueness and historical audit links, and unassigns their active leads.
  - **Customer soft removal (`DELETE /api/leads/:id`, Admin only)**: Removes a customer from active views while preserving all enquiries and pipeline history; displays an accessible confirmation dialog.
  - **Returning customer restoration**: If a soft-deleted customer submits a new public enquiry matching their phone or email, the existing record restores cleanly as `NEW` and `Unassigned`, retains historical records + restoration history, and notifies active Admins.
- **Persistent Role-Based Notification System**:
  - In-app `NotificationBell` with unread count badge, visibility-aware 30-second polling, `Mark All as Read`, per-user unread `New` badge next to enquiry counts, and auto-mark-read when opening Lead Details.
  - Scoped strictly by role and assignment, deduplicated via `(userId, eventKey)`, with dynamic privacy redaction (`canAccessLead: false`, `leadId: null`) whenever access is lost via reassignment or removal.

---

## Technology Stack

| Layer | Technology | Version / Notes |
| :--- | :--- | :--- |
| **Frontend & BFF** | Next.js (App Router, JavaScript), React | `next@^16.4.6`, `react@^19.3.1`, `react-dom@^19.3.1` |
| **Backend API** | Node.js (CommonJS) + Express.js | `Node.js v24 LTS`, `express@^5.3.0`, `zod@^4.6.7`, `bcrypt@6.0.0`, `jsonwebtoken@^9.0.3`, `express-rate-limit@^8.7.5`, `cors@^2.8.6` |
| **ORM & Database** | PostgreSQL + Prisma ORM | `PostgreSQL 17.x`, `@prisma/client@6.19.3`, `prisma@6.19.3` (CLI in `devDependencies`) |
| **Testing** | Jest + Supertest + Custom Full-Stack E2E | `jest@^30.5.2`, `supertest@^7.3.2`, `scripts/e2e-verify.js` |

---

## System Architecture

![FreshMart System Architecture Diagram](./docs/diagrams/Architecture-Diagram.png)

Source files: [`Architecture-Diagram.svg`](./docs/diagrams/Architecture-Diagram.svg) | [`Architecture-Diagram.mmd`](./docs/diagrams/Architecture-Diagram.mmd)

### How Requests & Security Boundaries Flow
1. **Public Visitors (`/`, `/enquiry`)**: Receive server-rendered SSR/SSG HTML with full `<title>` and `<meta name="description">` SEO metadata. Submitting `/enquiry` posts via same-origin Next.js proxy [`POST /api/public/enquiries`](./frontend/src/app/api/public/enquiries/route.js) to Express `POST /api/public/enquiries`.
2. **Authenticated BFF Proxy (`HttpOnly` JWT + CSRF)**: Staff login (`/api/session/login`) exchanges credentials with Express (`POST /api/auth/login`) and stores the signed HS256 JWT exclusively in an `HttpOnly`, `SameSite=Lax` cookie (`crm_session`) paired with a `crm_csrf` cookie. Browser calls to `/api/crm/[...path]` validate `Origin`/`Host` and `x-csrf-token` (`crypto.timingSafeEqual`), attach `Authorization: Bearer <token>` server-side, and auto-clear cookies on `401` or deactivated/removed `403`.
3. **Express REST API & Services**: Applies HTTP security headers, restricted `CORS_ORIGIN`, endpoint rate limiters, Zod schema validation, JWT verification with live DB active/soft-delete checks, RBAC (`requireRole`), and PostgreSQL transactions.

---

## User Roles & Workflows

### Admin vs. Sales Staff
- **Admin (`ADMIN`)**: Full visibility across all customer leads and KPI totals, filters (Search, Stage, Source, Assigned Staff), lead creation/editing/assignment/reassignment, staff account creation/activation/deactivation/soft-removal, customer soft-removal, and global activity notifications.
- **Sales Staff (`SALES_STAFF`)**: Views and manages only leads assigned to `assignedToId === req.user.id` (created leads auto-assign to self); logs follow-up enquiries, updates pipeline stages, views assigned stage history, and receives notifications scoped solely to currently assigned leads. Inactive or removed accounts are blocked immediately at login and JWT verification (`403`).

### Key Implemented Business Workflows
- **Public Customer Enquiry Workflow**: Validated for `fullName`, `message`, and at least one contact (`phone` or `email`). Forces `source = WEBSITE`, creates `NEW` unassigned lead (or attaches repeat enquiry / restores removed customer), creates scoped notifications, and returns generic `201 Created` without leaking `leadId` or customer existence.
- **Lead Deduplication Rules**:
  1. **Normalization**: Phones strip formatting characters (`spaces`, `-`, `()`, `.`), drop leading local `0` on 11-digit inputs, and prepend `DEFAULT_COUNTRY_CODE` (default `91`) on 10-digit local numbers (`10–15` digits required); emails trim and lowercase cleanly (`""` -> `null`).
  2. **Exact Match**: Single phone or email match logs a new `Enquiry` on the existing `Lead`, updates `lastEnquiryAt`, and enriches `email` if previously missing (public submissions cannot overwrite existing contact details).
  3. **Cross-Lead Conflict (`409 Conflict`)**: Phone matching Lead A and email matching Lead B never auto-merges; returns neutral `409` without exposing PII.
  4. **Concurrency**: Serialized using PostgreSQL `UNIQUE` indexes (`normalized_phone`, `normalized_email`), row-level `SELECT ... FOR UPDATE`, and `P2002` retry recovery.
- **Sales Pipeline Stages**: `NEW` -> `CONTACTED` -> `INTERESTED` -> `NEGOTIATION` -> `WON` / `LOST` (no-op same-stage updates rejected with `400`).
- **Role-Based Notifications**: Active Admins receive `NEW_CUSTOMER_ENQUIRY`, `REPEAT_CUSTOMER_ENQUIRY`, `RETURNING_CUSTOMER`, plus `FOLLOW_UP_ADDED` and `SALES_STATUS_UPDATED` triggered by Sales Staff. Assigned Sales Staff receive `LEAD_ASSIGNED`, `LEAD_REASSIGNED` (both outgoing and incoming assignees), `LEAD_UNASSIGNED`, `CUSTOMER_REMOVED`, and `REPEAT_CUSTOMER_ENQUIRY`.

---

## Database Overview

![FreshMart PostgreSQL ER Diagram](./docs/diagrams/ER-Diagram.png)

Source files: [`ER-Diagram.svg`](./docs/diagrams/ER-Diagram.svg) | [`ER-Diagram.mmd`](./docs/diagrams/ER-Diagram.mmd)

PostgreSQL manages **5 normalized tables** via Prisma ORM (`backend/prisma/schema.prisma`) across 3 SQL migrations:
1. **`users`**: Staff accounts (`ADMIN`, `SALES_STAFF`), unique `email`, `bcrypt` `password_hash`, `is_active`, `deleted_at`, and self-referencing `deleted_by_id`.
2. **`leads`**: Deduplicated customer records with unique nullable `normalized_phone` and `normalized_email`, SQL `CHECK` constraint `leads_at_least_one_contact_chk` ensuring at least one non-empty contact, `primary_source`, `current_stage`, `assigned_to_id`, `created_by_id`, soft-delete & audit columns (`deleted_at`, `deleted_by_id`, `last_removed_at`, `restored_at`), and `last_enquiry_at` descending sort index.
3. **`enquiries`**: Individual enquiry messages/visits (`source`, `message`, optional `submitted_by_id`). `ON DELETE CASCADE` on `lead_id`.
4. **`lead_stage_history`**: Immutable audit log (`from_stage`, `to_stage`, `changed_by_id`, `note`, `changed_at`) covering initial capture, pipeline transitions, customer removals, and returning-customer restorations.
5. **`notifications`**: Per-recipient alerts (`user_id`, `type`, `title`, `message`, nullable `lead_id`/`enquiry_id`, `is_read`, `read_at`) with unique deduplication constraint `(user_id, event_key)`.

---

## Project Folder Structure

```text
CRM Task-1/
├── docs/
│   ├── README.md                              # Documentation index & quick summary
│   ├── 01-project-overview-and-prd.md         # Overview, PRD & functional/non-functional specs
│   ├── 02-roles-and-architecture.md           # RBAC permissions matrix & system architecture
│   ├── 03-database-and-deduplication.md       # Schema, migrations, deduplication & restoration
│   ├── 04-api-and-frontend-plan.md            # REST API, BFF routes, SSR/SSG & UI gallery
│   ├── 05-roadmap-testing-and-checklist.md    # Coverage, security, traceability & checklist
│   ├── diagrams/                              # ER & Architecture diagrams (.png, .svg, .mmd)
│   ├── evidence/                              # Manual test screenshot capture guide
│   └── screenshots/                           # 8 demo screenshots from isolated test env
├── scripts/
│   └── e2e-verify.js                          # Portable full-stack E2E + security header runner
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma                      # 5 PostgreSQL models + 4 enums
│   │   ├── seed.js                            # Idempotent sample seed script
│   │   └── migrations/                        # 3 committed SQL migrations
│   ├── src/
│   │   ├── config/                            # env validation & Prisma singleton
│   │   ├── controllers/                       # auth, user, lead, public, notification
│   │   ├── middleware/                        # auth, role, validate, rateLimit, error
│   │   ├── routes/                            # /api/health*, /public, /auth, /users, /leads, /notifications
│   │   ├── services/                          # business logic, locking & notifications
│   │   ├── utils/                             # AppError, jwt, normalize
│   │   ├── validators/                        # Zod validation schemas
│   │   ├── app.js                             # Express app, headers, CORS, routes
│   │   └── server.js                          # HTTP server entry point (Port 5000)
│   ├── tests/
│   │   ├── jest.env.js                        # Dedicated retail_crm_test env loader
│   │   ├── setup.js                           # Test DB safety guard & truncate helper
│   │   ├── unit/                              # normalize & env/jwt unit tests
│   │   └── integration/                       # 8 integration suites (Supertest + PostgreSQL)
│   ├── .env.example
│   ├── .env.test.example
│   ├── jest.config.js
│   └── package.json
├── frontend/
│   ├── public/images/                         # Storefront hero photograph
│   ├── src/
│   │   ├── app/                               # App Router pages, layout, globals.css, BFF routes
│   │   ├── components/                        # Dashboard, NotificationBell, Modals, Forms
│   │   └── lib/                               # SSR session helper, CSRF client, formatters
│   ├── .env.example
│   ├── next.config.js                         # Next.js security headers & CSP
│   └── package.json
├── .gitignore
└── README.md
```

---

## Setup & Running Locally (Windows PowerShell)

### Prerequisites
- **Node.js `v24.x` LTS** (use `npm.cmd` / `npx.cmd` in Windows PowerShell if execution policy restricts `npm.ps1`)
- **PostgreSQL `17.x`** running on port `5432`
- **Git**

### 1. Clone & Configure PostgreSQL Databases
Create a dedicated non-superuser PostgreSQL role and three databases (`retail_crm_dev`, `retail_crm_test`, and `retail_crm_shadow` for Prisma `migrate dev` shadow checks):

```sql
CREATE ROLE crm_user WITH LOGIN PASSWORD '<STRONG_LOCAL_DB_PASSWORD>';
CREATE DATABASE retail_crm_dev OWNER crm_user;
CREATE DATABASE retail_crm_test OWNER crm_user;
CREATE DATABASE retail_crm_shadow OWNER crm_user;
```

### 2. Configure Environment Variables (Use Placeholders Only)

Create private environment files from the tracked examples (`Copy-Item` in PowerShell):

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item backend\.env.test.example backend\.env.test
Copy-Item frontend\.env.example frontend\.env.local
```

Configure `backend/.env`:
```env
PORT=5000
NODE_ENV=development
CORS_ORIGIN=http://localhost:3000
DEFAULT_COUNTRY_CODE=91
DATABASE_URL="postgresql://<DB_USER>:<DB_PASSWORD>@localhost:5432/retail_crm_dev?schema=public"
SHADOW_DATABASE_URL="postgresql://<DB_USER>:<DB_PASSWORD>@localhost:5432/retail_crm_shadow?schema=public"
JWT_SECRET="<GENERATE_64_HEX_CHARS>"
JWT_EXPIRES_IN="1d"
SEED_ADMIN_EMAIL="admin@freshmart.local"
SEED_ADMIN_PASSWORD="<PRIVATE_ADMIN_PASSWORD>"
SEED_STAFF_PASSWORD="<PRIVATE_STAFF_PASSWORD>"
```

Configure `backend/.env.test` (must point to `retail_crm_test`; Jest tests assert `current_database() === 'retail_crm_test'`):
```env
PORT=5001
NODE_ENV=test
CORS_ORIGIN=http://localhost:3000
DEFAULT_COUNTRY_CODE=91
DATABASE_URL="postgresql://<DB_USER>:<DB_PASSWORD>@localhost:5432/retail_crm_test?schema=public"
JWT_SECRET="<GENERATE_TEST_64_HEX_CHARS>"
JWT_EXPIRES_IN="1d"
```

Configure `frontend/.env.local`:
```env
API_URL=http://localhost:5000
NEXT_PUBLIC_API_URL=http://localhost:5000
```

> Generate strong random secrets in PowerShell using:
> `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`

### 3. Install Dependencies

```powershell
cd backend
npm.cmd install

cd ..\frontend
npm.cmd install
```

### 4. Apply Prisma Migrations & Seed Development Data

```powershell
cd ..\backend
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npx.cmd prisma db seed
```

To apply the same schema to the isolated test database (`retail_crm_test`):

```powershell
$env:DATABASE_URL="postgresql://<DB_USER>:<DB_PASSWORD>@localhost:5432/retail_crm_test?schema=public"
npx.cmd prisma migrate deploy
Remove-Item Env:\DATABASE_URL
```

### 5. Start Backend & Frontend (Development)

Open two PowerShell terminals:

```powershell
# Terminal 1 — Backend API (http://localhost:5000)
cd backend
npm.cmd run dev
```

```powershell
# Terminal 2 — Next.js Frontend (http://localhost:3000)
cd frontend
npm.cmd run dev
```

Health checks:
```powershell
Invoke-RestMethod http://localhost:5000/api/health
Invoke-RestMethod http://localhost:5000/api/health/db
```

---

## Testing & Production Build Commands

```powershell
# 1. Backend unit + integration tests (isolated retail_crm_test DB)
cd backend
npm.cmd test
npm.cmd run test:coverage

# 2. Frontend production build
cd ..\frontend
npm.cmd run build

# 3. Full-stack E2E + security header verification (isolated port 3001 + retail_crm_test)
cd ..
node scripts/e2e-verify.js
```

### Production Startup Commands (Local Verification)

```powershell
# Backend
cd backend
npm.cmd start

# Frontend (after npm.cmd run build)
cd frontend
npm.cmd start
```

---

## Actual Verified Test Results & Coverage

- **Backend Automated Suite (`npm.cmd run test:coverage`)** — [backend-test-results.png](./docs/evidence/backend-test-results.png):
  - **10 / 10 test suites passed**, **61 / 61 tests passed**, `0` failures, `0` skipped (`52.021s` runtime).
  - **Coverage**: `95.00%` Statements | `83.55%` Branches | `100%` Functions | `95.14%` Lines.
- **Full-Stack E2E (`node scripts/e2e-verify.js`)** — [full-stack-e2e-results.png](./docs/evidence/full-stack-e2e-results.png):
  - **7 / 7 check blocks passed**: HTTP security headers & SSR/SSG HTML, public enquiry proxy & Admin notification, notification role isolation, assignment & latest-enquiry sorting + repeat enquiry, per-user unread badge scoping, Sales Staff follow-up/stage alerts + `403` RBAC guards, and customer soft removal + notification redaction + returning customer restoration.
- **Frontend Production Build (`npm.cmd run build`)** — [production-build-results.png](./docs/evidence/production-build-results.png): Exited `0` cleanly (`/` dynamic SSR, `/enquiry` static SSG, `/login`, `/dashboard*`, `/api/*`).

---

## Security Features & Known Dependency Findings

### Implemented Security Controls
- `bcrypt` password hashing (cost factor `10`) with password hashes stripped from all API payloads.
- HS256 JWT authentication (`issuer`, `audience`, `exp`) stored exclusively in `HttpOnly`, `SameSite=Lax` cookies via Next.js BFF; double-submit `crm_csrf` (`crypto.timingSafeEqual`) + `Origin`/`Host` validation on state-changing requests.
- Per-request database user verification (blocking removed/deactivated users and role mismatches immediately).
- Endpoint rate limiters (`15` failed logins / `15m`, `20` public enquiries / `15m`) and Zod schema validation on all inputs.
- HTTP security headers on Express (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, `x-powered-by` disabled) and Next.js (adds `Cross-Origin-Opener-Policy: same-origin` and `Content-Security-Policy`).
- Strict notification access validation and customer detail redaction when access is revoked.

### Known Dependency Audit Findings (Not Eliminated)
The codebase is **not claimed to be completely vulnerability-free**; existing versions (`prisma@6.19.3`, `@prisma/client@6.19.3`, `jest@^30.5.2`) are intentionally preserved without running `npm audit fix --force`:
- **Frontend (`frontend/`)**: `0` vulnerabilities (`0 critical`, `0 high`, `0 moderate`, `0 low`).
- **Backend Production Audit (`npm.cmd audit --omit=dev`)**: **4 high** severity findings via `prisma@6.19.3 -> @prisma/config@6.19.3`:
  - `deepmerge-ts <8.0.0` (`GHSA-ggr8-5vv4-36mx`) and `effect <=3.22.0` (`GHSA-7589-6fvf-x4pw`).
  - *Why present under `--omit=dev`*: `prisma` is listed in `devDependencies`, but `@prisma/client@6.19.3` has a non-optional `peerDependencies.prisma` entry in `package-lock.json`.
  - *Exposure*: Express runtime imports only `@prisma/client`, never `prisma` CLI or `@prisma/config`.
- **Backend Development Dependencies (`devDependencies`)**: **18 moderate** findings under `jest@^30.5.2` (`glob <=14.0.5`, `minimatch 7.0.0 - 11.0.7` across 16 Jest/Istanbul packages — test runner only).
- See [docs/05-roadmap-testing-and-checklist.md](./docs/05-roadmap-testing-and-checklist.md#16-security-verification--known-findings) for full advisory paths and remediation guidance.

---

## Deployment Considerations & Known Limitations

- **Not Yet Deployed**: All verification has been run locally (`localhost:3000` and `localhost:5000`); production cloud deployment is outside Stage 1 scope.
- **Reverse Proxy & HTTPS (`trust proxy` / Cookies)**: When deploying behind Nginx, Cloudflare, or a cloud load balancer, configure Express `trust proxy` explicitly for that topology so `express-rate-limit` inspects client IPs accurately, and serve over HTTPS (`COOKIE_SECURE=true` or valid `x-forwarded-proto: https`) so `Secure` cookies are enforced.
- **In-Memory Rate Limit Store**: Single-process store; multi-instance horizontal scaling would require a shared store (such as Redis).
- **Manual External Channels**: Phone, WhatsApp, and Store Visit enquiries are entered manually by staff (no third-party WhatsApp Business API or telephony integration).
- **Notification Delivery**: Implemented via database-backed 30-second visibility-aware polling (no WebSocket server or outbound email/SMS alerts in Stage 1).
