# Sections 13–17: Implementation Summary, Testing, Security Findings, Traceability & Submission Checklist

---

## 13. Completed Implementation Phases

| Phase | Scope Delivered | Status |
| :--- | :--- | :--- |
| **Phase 0–1** | Workspace setup, Next.js 16 + Express 5 scaffold, `/api/health` + `/api/health/db`, PostgreSQL 17 setup | Completed |
| **Phase 2** | Prisma schema (`users`, `leads`, `enquiries`, `lead_stage_history`), initial migration, `seed.js` | Completed |
| **Phase 3** | JWT authentication, `bcrypt` hashing, Admin staff management (`GET/POST/PATCH /api/users`), rate limiters | Completed |
| **Phase 4** | Normalization, multi-source lead capture, deduplication (`P2002` + `409` conflict), public enquiry endpoint | Completed |
| **Phase 5** | Sales pipeline stages (`NEW`..`LOST`), row-level locking (`FOR UPDATE`), immutable stage history | Completed |
| **Phase 6** | FreshMart green-and-white Next.js App Router UI, BFF `HttpOnly` cookie + CSRF architecture, SSR/SSG SEO | Completed |
| **Phase 7–7.2** | UI polish, inactive assignee label preservation, staff soft removal (`DELETE /api/users/:id`), follow-up UX | Completed |
| **Phase 7.3** | Customer soft deletion (`DELETE /api/leads/:id`), returning customer restoration, role-based notifications + redaction, latest enquiry sorting, Express & Next.js HTTP security headers | Completed |
| **Phase 8** | Final `README.md`, updated `docs/`, ER & Architecture diagrams (`.png/.svg/.mmd`), website screenshots, portable `scripts/e2e-verify.js`, security & traceability sign-off | Completed |

---

## 14. Testing & Coverage Report

All automated tests execute strictly against the isolated `retail_crm_test` database (`assertTestDatabase()` guard in [backend/tests/setup.js](../backend/tests/setup.js)) and leave `retail_crm_dev` untouched.

### 14.1 Backend Jest Suite (`cd backend && npm.cmd run test:coverage`)
- **Result**: **10 / 10 test suites passed**, **61 / 61 tests passed**, **0 failures**, **0 skipped** (`52.021s` runtime).
- **Suites Executed**:
  1. `tests/unit/normalize.test.js`
  2. `tests/unit/envAndJwt.test.js`
  3. `tests/integration/health.test.js` (includes Express security header assertions)
  4. `tests/integration/auth.test.js`
  5. `tests/integration/users.test.js` (includes staff soft deletion & lockout checks)
  6. `tests/integration/rateLimit.test.js`
  7. `tests/integration/publicEnquiry.test.js`
  8. `tests/integration/leads.test.js`
  9. `tests/integration/pipeline.test.js`
  10. `tests/integration/customerRemovalAndNotifications.test.js`
- **Code Coverage (`All files`)**:
  - **Statements**: `95.00%`
  - **Branches**: `83.55%`
  - **Functions**: `100.00%`
  - **Lines**: `95.14%`

### 14.2 Full-Stack End-to-End Verification (`node scripts/e2e-verify.js`)
- **Result**: **7 / 7 check blocks passed** against `next start` (`port 3001`) + Express backend (`retail_crm_test`):
  1. Express & Next.js HTTP security headers + SSR/SSG public HTML verification
  2. Public enquiry submission through frontend `/api/public/enquiries` proxy -> Admin notification
  3. Admin notification & `unreadEnquiryCount` vs. Sales Staff isolation
  4. Staff assignment, Latest Enquiry Sorting, and repeat public enquiry alerts
  5. Per-user auto-read isolation (`Admin` vs. `Sales Staff`)
  6. Sales Staff follow-up/stage alerts to Admin + `403` RBAC guards (delete & cross-user notification read)
  7. Customer soft removal, notification privacy redaction, and Returning Customer restoration

### 14.3 Frontend Production Build (`cd frontend && npm.cmd run build`)
- **Result**: Exited `0` cleanly (`/` dynamic SSR, `/enquiry` static SSG, `/login`, `/dashboard`, `/dashboard/leads/[id]`, `/dashboard/users`, `/api/public/enquiries`, `/api/crm/[...path]`, `/api/session/*`).

### 14.4 Verified Terminal Evidence Screenshots
- [backend-test-results.png](./evidence/backend-test-results.png) (`10/10` suites, `61/61` tests, `95.00%` statements / `83.55%` branches / `100%` functions / `95.14%` lines, `52.021s`)
- [full-stack-e2e-results.png](./evidence/full-stack-e2e-results.png) (`7/7` full-stack E2E checks passed)
- [production-build-results.png](./evidence/production-build-results.png) (`next build` succeeded cleanly)

---

## 15. Requirements Traceability Matrix

| Internship Requirement | Implemented Functionality | Key Source Files | Automated Test / Build Evidence | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Multi-source lead capture** | Public `/enquiry` (`WEBSITE`) + Staff lead/follow-up (`WEBSITE`, `PHONE`, `WHATSAPP`, `STORE_VISIT`) | `backend/src/routes/public.routes.js`, `lead.routes.js`, `lead.service.js`, `frontend/src/components/EnquiryForm.jsx`, `DashboardClient.jsx`, `LeadDetailClient.jsx` | `publicEnquiry.test.js`, `leads.test.js`, `scripts/e2e-verify.js` | Complete |
| **Lead duplicate detection rules** | Deterministic phone/email normalization, unique index + `FOR UPDATE` + `P2002` recovery, `409` non-PII conflict, soft-deleted returning restore | `backend/src/utils/normalize.js`, `backend/src/services/lead.service.js`, `docs/03-database-and-deduplication.md` | `normalize.test.js`, `publicEnquiry.test.js`, `leads.test.js`, `customerRemovalAndNotifications.test.js` | Complete |
| **Sales pipeline stages & stage history** | `NEW`, `CONTACTED`, `INTERESTED`, `NEGOTIATION`, `WON`, `LOST` + immutable `lead_stage_history` table & UI view | `backend/prisma/schema.prisma`, `lead.service.js` (`updateLeadStage`, `getLeadHistory`, `removeLead`), `LeadDetailClient.jsx` | `pipeline.test.js`, `customerRemovalAndNotifications.test.js` | Complete |
| **Role-based access control (RBAC)** | `ADMIN`, `SALES_STAFF`, `PUBLIC` enforcement across routes, lead scoping, staff lifecycle, customer deletion & notification redaction | `role.middleware.js`, `auth.middleware.js`, `user.routes.js`, `lead.routes.js`, `notification.routes.js`, `notification.service.js` | `auth.test.js`, `users.test.js`, `leads.test.js`, `pipeline.test.js`, `customerRemovalAndNotifications.test.js` | Complete |
| **Relational DB schema & migrations** | 5 normalized tables, enums, FKs, indexes, `leads_at_least_one_contact_chk`, 3 SQL migrations | `backend/prisma/schema.prisma`, `backend/prisma/migrations/*` | `prisma migrate status`, `health.test.js`, `docs/diagrams/ER-Diagram.png` | Complete |
| **Authenticated REST APIs with validation** | JWT HS256 Auth (`crm_session` `HttpOnly` BFF proxy + CSRF) + Zod validation on all inputs | `validate.middleware.js`, `validators/*.js`, `jwt.js`, `frontend/src/app/api/crm/[...path]/route.js` | `auth.test.js`, `rateLimit.test.js`, `envAndJwt.test.js`, all integration suites | Complete |
| **Automated tests & seed data** | 10 Jest suites (61 tests), 7/7 E2E script, idempotent `backend/prisma/seed.js` | `backend/tests/*`, `backend/prisma/seed.js`, `scripts/e2e-verify.js` | `npm.cmd run test:coverage` (61/61 pass), `node scripts/e2e-verify.js` (7/7 pass) | Complete |
| **SSR or SSG for public pages** | `/` rendered via **SSR** (`force-dynamic`); `/enquiry` rendered via **SSG** (`○ Static`) with SEO metadata & `robots.js` | `frontend/src/app/page.js`, `frontend/src/app/enquiry/page.js`, `frontend/src/app/robots.js` | `npm.cmd run build`, `scripts/e2e-verify.js` Check 1 | Complete |
| **Deliverable: ER diagram image** | Exported ER diagram PNG/SVG + editable Mermaid source | `docs/diagrams/ER-Diagram.png`, `.svg`, `.mmd` | Verified visually via image inspection | Complete |
| **Deliverable: Test-run screenshot** | Genuine PowerShell screenshots of Jest coverage, E2E checks, and Next.js build | `docs/evidence/backend-test-results.png`, `full-stack-e2e-results.png`, `production-build-results.png` | Captured and verified readable cleanly | Complete |
| **Deliverable: GitHub repository link** | Clean local Git history ready; push intentionally deferred pending user approval | Repository root + `.gitignore` | Local Git commit verified clean | Pending user push approval |

---

## 16. Security Verification & Known Findings

### 16.1 Known Dependency Vulnerability Findings (Honestly Documented)
Dependency versions (`prisma@6.19.3`, `@prisma/client@6.19.3`, `jest@^30.5.2`) were preserved intentionally; this project is **not** claimed to be vulnerability-free.

1. **Frontend (`frontend/`)**: **0** vulnerabilities (`npm.cmd audit --json` & `--omit=dev`).
2. **Backend Production Audit (`npm.cmd audit --omit=dev`)**: **4 high** severity findings via `prisma@6.19.3`:
   - `deepmerge-ts` (`7.1.5`, `<8.0.0`, High, `GHSA-ggr8-5vv4-36mx`): `prisma@6.19.3 -> @prisma/config@6.19.3 -> deepmerge-ts`.
   - `effect` (`3.21.0`, `<=3.22.0`, High, `GHSA-7589-6fvf-x4pw`): `prisma@6.19.3 -> @prisma/config@6.19.3 -> effect`.
   - `@prisma/config` (`6.19.3`) & `prisma` (`6.19.3`): flagged transitively; included under `--omit=dev` because `@prisma/client@6.19.3` lists `"peerDependencies": { "prisma": "*" }` cleanly as non-optional in `package-lock.json` even though `prisma` is declared in `devDependencies`.
   - **Runtime Exposure**: Express runtime (`backend/src/`) imports only `@prisma/client` via `src/config/prisma.js` and never loads `prisma` CLI or `@prisma/config`. Untrusted user requests cannot reach these packages.
3. **Backend Development Audit (`devDependencies`)**: **18 moderate** findings under `jest@^30.5.2` (test runner & coverage only):
   - `glob <=14.0.5` (`GHSA-3g3m-2fjr-6pw4`, `GHSA-qxr8-q827-836c`, `GHSA-c6wh-w8c3-cv3g`) and `minimatch 7.0.0 - 11.0.7` (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`) across 16 Jest/Istanbul packages (`@jest/*`, `babel-jest`, `babel-plugin-istanbul`, `jest*`, `test-exclude`). Never included in production runtime.
4. **Recommended Future Remediation**:
   - In production builds/containers, run `prisma generate` + `prisma migrate deploy` in a build/release stage and omit `prisma` CLI from final runtime containers (`--omit=dev --legacy-peer-deps` after copying generated client artifacts).
   - Schedule an explicit Prisma 7 (`7.10.1+` + `prisma.config.ts`) upgrade and Jest upstream dependency update after Phase 8 planning approval.

### 16.2 HTTP Headers & Production Hosting Requirements
- **Configured HTTP Security Headers**:
  - **Express ([backend/src/app.js](../backend/src/app.js))**: `app.disable('x-powered-by')`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Resource-Policy: same-site`.
  - **Next.js ([frontend/next.config.js](../frontend/next.config.js))**: `poweredByHeader: false`, plus `Cross-Origin-Opener-Policy: same-origin` and `Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`.
- **Production Deployment Requirements (Not Yet Deployed)**:
  - **HTTPS & Cookies**: Serve behind TLS termination and set `COOKIE_SECURE=true` (or forward `X-Forwarded-Proto: https`) so `crm_session` and `crm_csrf` enforce the `Secure` attribute.
  - **`trust proxy`**: Currently omitted until the exact reverse-proxy / cloud architecture is confirmed; configure `app.set('trust proxy', 1)` (or exact hop count) before production launch so rate limiting reads client IPs accurately.
  - **Environment Isolation**: Configure production-strong `JWT_SECRET` (64+ hex bytes), strict `CORS_ORIGIN`, `API_URL`, and least-privilege `DATABASE_URL`.

---

## 17. Final Internship Submission Checklist

- [x] **Clean Git Repository**: Excludes `.env`, `.env.local`, `.env.test`, SQL backups, `node_modules/`, `.next/`, and `coverage/`; complete `README.md` and `docs/`.
- [x] **Database ER Diagram**: `docs/diagrams/ER-Diagram.png`, `.svg`, `.mmd` verified readable and matching Prisma schema + migrations.
- [x] **System Architecture Diagram**: `docs/diagrams/Architecture-Diagram.png`, `.svg`, `.mmd` verified readable.
- [x] **Website Screenshots (8 Demo Screens)**: Captured from isolated test environment with fictional data in `docs/screenshots/`.
- [x] **All Core & Extended Tests Passing**: 61/61 backend tests (10/10 suites, `95.00%` statements / `83.55%` branches / `100%` functions / `95.14%` lines in `52.021s`), 7/7 E2E checks, and Next.js production build verified.
- [x] **Terminal Test & Build Screenshots**: Genuine screenshots verified in `docs/evidence/` ([backend-test-results.png](./evidence/backend-test-results.png), [full-stack-e2e-results.png](./evidence/full-stack-e2e-results.png), [production-build-results.png](./evidence/production-build-results.png)).
- [ ] **GitHub Repository Creation & Push**: Pending user approval before creating remote GitHub repository, pushing commits, and submitting link to portal.
