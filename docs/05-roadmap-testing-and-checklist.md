# Sections 12–15: Roadmap, Testing Strategy, Submission Checklist & Risks

---

## 12. Phase-by-Phase Implementation Roadmap

Each phase ends with a clear verification step so you can build confidently step-by-step without getting overwhelmed.

### Phase 1: Project Initialization & Database Foundation
- **Goal**: Set up Git, folder structure, PostgreSQL databases (`dev` and `test`), Prisma schema, migrations, and seed data.
- **Tasks**:
  1. Initialize Git repository and root `.gitignore` (`node_modules`, `.env`, `.next`, `coverage`).
  2. Create `backend/package.json` with pinned stable dependencies (`express`, `@prisma/client`, `prisma`, `zod`, `jsonwebtoken`, `bcrypt`, `cors`, `helmet`, `dotenv`, `jest`, `supertest`).
  3. Write `backend/prisma/schema.prisma` with `User`, `Lead`, `Enquiry`, and `LeadStageHistory` models, enums, foreign keys, and unique constraints.
  4. Run `npx prisma migrate dev --name init` to create the PostgreSQL tables.
  5. Write `backend/prisma/seed.js` (idempotent `upsert` seed creating 1 Admin, 2 Sales Staff, sample leads across stages, enquiries, and stage history).
- **Phase 1 Verification**: `npx prisma migrate status` succeeds and `npx prisma db seed` populates sample data cleanly (verified via `npx prisma studio`).

### Phase 2: Express App Skeleton, Security Middleware & Auth API
- **Goal**: Boot the Express server, handle errors consistently, and implement JWT login + Admin user management.
- **Tasks**:
  1. Create `src/config/env.js` (validate `DATABASE_URL`, `JWT_SECRET`, `PORT`, `CORS_ORIGIN` on startup).
  2. Create `src/app.js` and `src/server.js` with `helmet`, `cors`, `express.json()`, `/api/health`, and centralized `error.middleware.js`.
  3. Implement `auth.middleware.js`, `role.middleware.js`, and `validate.middleware.js` (Zod).
  4. Build `POST /api/auth/login` and `GET /api/auth/me`.
  5. Build Admin user endpoints: `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id`.
- **Phase 2 Verification**: Manual `curl`/Postman checks or initial Supertest checks confirm login returns JWT, invalid passwords return `401`, and `SALES_STAFF` gets `403` on `/api/users`.

### Phase 3: Lead Capture, Normalization & Concurrency-Safe Deduplication
- **Goal**: Implement the core deduplication engine for both public enquiries and staff lead entry.
- **Tasks**:
  1. Write `src/utils/normalize.js` (`normalizePhone`, `normalizeEmail`).
  2. Write `src/validators/lead.validator.js` (public & internal lead Zod schemas).
  3. Build `leadService.createOrMergeLead()` using `prisma.$transaction()` and `P2002` unique-violation catch/recovery.
  4. Wire `POST /api/public/enquiries` (no auth, `source = WEBSITE`, privacy-safe response) and `POST /api/leads` (authenticated `ADMIN` / `SALES_STAFF`).
- **Phase 3 Verification**: Submitting `"9876543210"` and `"+91 98765-43210"` creates **1** `Lead` and **2** `Enquiry` rows; parallel `Promise.all` requests create only **1** `Lead`.

### Phase 4: Lead Scoping, Assignment & Pipeline Stage History
- **Goal**: Complete all CRM pipeline tracking, RBAC scoping, and immutable stage-change history.
- **Tasks**:
  1. Build `GET /api/leads` (pagination, stage/source/search filters, RBAC scoping: all for `ADMIN`, assigned-only for `SALES_STAFF`).
  2. Build `GET /api/leads/:id` and `PATCH /api/leads/:id` with ownership check (`403` if unassigned to `SALES_STAFF`).
  3. Build `PATCH /api/leads/:id/assign` (`ADMIN` only).
  4. Build `PATCH /api/leads/:id/stage` (atomic transaction updating `currentStage` and inserting `LeadStageHistory` with `fromStage`, `toStage`, `changedById`, `changedAt`, `note`) and `GET /api/leads/:id/history`.
- **Phase 4 Verification**: Stage changes appear immediately in `/api/leads/:id/history` in chronological order; `SALES_STAFF` cannot view or update another staff member's lead.

### Phase 5: Automated Testing Suite (Jest + Supertest)
- **Goal**: Achieve reliable automated test coverage across all official deliverables.
- **Tasks**:
  1. Configure `jest.config.js` (sequential execution `--runInBand` so integration tests share the test DB cleanly without race interference).
  2. Write unit tests (`tests/unit/normalize.test.js`).
  3. Write integration tests (`auth.test.js`, `users.test.js`, `publicEnquiry.test.js`, `leadsDeduplication.test.js`, `pipelineHistory.test.js`) against a dedicated test PostgreSQL database.
  4. Capture a clean passing test-run screenshot for submission.
- **Phase 5 Verification**: `npm test` exits with code `0` and all unit + integration test suites pass with zero skipped tests.

### Phase 6: Minimal Next.js (JavaScript) Frontend (SSR/SSG Public Pages + Demo UI)
- **Goal**: Satisfy the public SSR/SSG SEO requirement and provide a clean minimal demonstration UI.
- **Tasks**:
  1. Initialize `frontend/` with Next.js (JavaScript, App Router).
  2. Build SEO-friendly public pages `/` (SSG) and `/enquiry` (SSR/SSG shell + `EnquiryForm.jsx` client component).
  3. Build minimal internal demo pages: `/login`, `/dashboard`, `/dashboard/leads/[id]`, and `/dashboard/users`.
  4. Verify `curl http://localhost:3000` and `curl http://localhost:3000/enquiry` return full server-rendered HTML (verifying SEO compliance).

### Phase 7: Documentation, ER Diagram Export & Final Review
- **Goal**: Polish `README.md`, generate final ER diagram image, verify clean clone-and-run setup, and prepare submission artifacts.

---

## 13. Testing Strategy and Acceptance Criteria

### 13.1 Testing Strategy (Jest + Supertest) [Official + Proposed]
- **Dedicated Test Database**: Configure `.env.test` pointing to a separate PostgreSQL database (e.g., `retail_crm_test`) so running tests never deletes development/seed data.
- **Database Reset Between Tests**: `tests/setup.js` truncates tables (`lead_stage_history`, `enquiries`, `leads`, `users`) in `beforeEach` so every test starts from a known clean state.
- **Run Sequentially**: Run Jest with `--runInBand` (`jest --runInBand`) because integration tests share one PostgreSQL test database. (Within `leadsDeduplication.test.js`, we still fire concurrent HTTP requests via `Promise.all` to test race-condition deduplication!)

### 13.2 Required Test Cases & Acceptance Criteria

| Feature Area | Acceptance Criteria (Must Pass) |
| :--- | :--- |
| **Normalization (Unit)** | Phone numbers with spaces, dashes, brackets, leading `0`, or `+91` normalize identically; blank emails normalize to `null`; uppercase emails lowercase cleanly. |
| **Auth & Security** | Valid staff credentials return JWT; wrong password returns `401`; deactivated staff (`isActive=false`) cannot log in (`403`) or call protected endpoints; missing/tampered JWT returns `401`. |
| **Validation (Zod)** | Missing name, invalid phone (`"123"`), bad email (`"abc@"`), invalid source (`"INSTAGRAM"`), or invalid stage (`"CLOSED"`) returns `400` with clear validation error details. |
| **RBAC Enforcement** | `SALES_STAFF` gets `403` on `GET/POST/PATCH /api/users`, `PATCH /api/leads/:id/assign`, and any lead assigned to a different staff member. `ADMIN` can access all leads and assign leads. |
| **Deduplication** | Submitting same phone via `WEBSITE` then `WHATSAPP` results in **1** `Lead` and **2** `Enquiry` rows. Submitting matching email with new phone enriches/merges safely. Conflicting phone (Lead A) + email (Lead B) **never auto-merges**, leaves both leads untouched, and returns `409 Conflict` with **zero existing customer PII** exposed (for both `/api/leads` and `/api/public/enquiries`). |
| **Concurrency Safety** | Sending 5 simultaneous `POST /api/public/enquiries` (or `POST /api/leads`) requests with the exact same phone via `Promise.all(...)` creates **exactly 1** `Lead` row and **5** `Enquiry` rows without `500` errors. |
| **Pipeline & History** | Creating a lead logs initial `LeadStageHistory` (`null -> NEW`). Updating `NEW -> CONTACTED -> INTERESTED` logs 2 additional history rows with exact `fromStage`, `toStage`, `changedById`, and `changedAt`. Updating to the same stage returns `400`. |
| **Public SEO Pages** | Fetching `/` and `/enquiry` returns `200 OK` HTML containing page headings, store copy, and `<title>` / `<meta name="description">` directly in the server HTML response (not an empty `<div id="root">`). |

---

## 14. Final Submission Checklist

Official company submission items + supporting engineering checks:

- [ ] **GitHub Repository Link**:
  - Clean commit history (no `.env` secrets or `node_modules` committed).
  - Root `README.md` with step-by-step setup, `.env.example`, migration, seed, and test commands.
  - All `docs/` planning documents included.
- [ ] **ER Diagram Image**:
  - Exported high-resolution PNG or SVG showing all 4 tables (`users`, `leads`, `enquiries`, `lead_stage_history`), primary keys, foreign keys, unique constraints, and cardinalities.
- [ ] **Test-Run Screenshot**:
  - Clear terminal screenshot showing `npm test` executing all Jest + Supertest suites and passing with zero failures/skips.
- [ ] **Deliverable Verification**:
  - [ ] Duplicate-lead detection rules documented (`docs/03-database-and-deduplication.md`) and tested.
  - [ ] Pipeline stages (`NEW`..`LOST`) with immutable history implemented and tested.
  - [ ] Role-based access (`ADMIN`, `SALES_STAFF`, `Public`) enforced and tested.
  - [ ] Public pages (`/`, `/enquiry`) verified using SSR/SSG for SEO.
  - [ ] Database migrations and `prisma/seed.js` run cleanly on a fresh database.

---

## 15. Missing Requirements, Assumptions & Technical Risks

### 15.1 Missing Requirements & Assumptions (To Confirm Before/During Phase 1)
1. **Definition of "Permitted Leads" for Sales Staff**:
   - *Gap*: The brief states Sales Staff can *"View and manage permitted leads"* without defining the exact rule.
   - *Assumption*: Sales Staff can view and manage leads **assigned to them** (`assignedToId === user.id`), and leads created by Sales Staff are auto-assigned to them. Unassigned website leads are triaged and assigned by an Admin.
2. **Phone Number Country Scope**:
   - *Gap*: No country or phone format was specified for the supermarket chain.
   - *Assumption*: Configurable `DEFAULT_COUNTRY_CODE` (e.g., `91` for India or `1` for US) in `.env` so 10-digit local numbers normalize consistently with international `+` inputs.
3. **Pipeline Stage Transition Order**:
   - *Gap*: The brief does not state whether stages must move strictly forward (`New -> Contacted -> Interested`) or allow skipping/reopening (e.g., `New -> Lost` or `Lost -> Contacted`).
   - *Assumption*: Allow flexible transitions between any two *different* stages (as long as `fromStage !== toStage`) so staff can mark a cold lead `LOST` immediately or reopen a `LOST` lead if the customer returns.
4. **Duplicate Lead Behaviour**:
   - *Gap*: The brief asks for *"documented duplicate-lead detection rules"* without specifying whether duplicates should be rejected (`409`) or merged.
   - *Assumption*: Merge repeat enquiries into the existing `Lead` via the `enquiries` table (no duplicate `Lead` created, no customer message lost), and return `409 Conflict` only on cross-lead phone/email collisions.

### 15.2 Technical Risks & Local Environment Observations
1. **Local Tools Check (Observed During Workspace Inspection)**:
   - Node.js (`v20.18.0`) and npm (`10.8.2`) are installed and ready.
   - **`git` and `psql` were not found in the Windows PowerShell `PATH`**.
   - *Mitigation*: Before starting Phase 1, verify whether Git and PostgreSQL are installed in custom directories (and add them to `PATH`) or install Git for Windows and PostgreSQL locally so we can run migrations, tests, and push to GitHub.
2. **`bcrypt` Native Compilation on Windows**:
   - *Risk*: `bcrypt` uses native C++ bindings (`node-gyp`), which can fail to install on Windows if Visual Studio C++ Build Tools / Python are missing.
   - *Mitigation*: We will test installing `bcrypt` first (since it is in the specified stack). If Windows lacks C++ build tools, `bcrypt` prebuilt binaries on Node 20 usually work, or we can troubleshoot/fall back cleanly if needed with your approval.
3. **CommonJS vs. ESM with Jest**:
   - *Risk*: Modern Express/Prisma tutorials sometimes mix ESM (`import/export`) with Jest, causing confusing `SyntaxError: Cannot use import statement outside a module` errors for beginners.
   - *Mitigation*: Use **CommonJS (`require`/`module.exports`)** across `backend/` so Express, Prisma, Zod, Jest, and Supertest work out of the box without experimental flags.
4. **Next.js SSR/SSG vs. Client Components**:
   - *Risk*: Beginners often put `'use client'` at the top of `page.js`, accidentally disabling SSR/SSG SEO rendering.
   - *Mitigation*: Keep `src/app/page.js` and `src/app/enquiry/page.js` as Server Components and isolate `'use client'` strictly to `src/components/EnquiryForm.jsx`.
