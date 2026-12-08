# Sections 5–6: User Roles, Permissions Matrix & System Architecture

---

## 5. User Roles and Permissions Matrix

### Role Definitions
- **Public Customer (`PUBLIC`)**: Unauthenticated storefront visitor viewing SEO pages (`/`, `/enquiry`) and submitting website enquiries (`POST /api/public/enquiries`). Has zero access to internal endpoints or customer records.
- **Sales Staff (`SALES_STAFF`)**: Store sales representative managing leads currently assigned to them (`assignedToId === req.user.id` and `deletedAt === null`). Can create leads (auto-assigned to self), record follow-up enquiries, update customer info and pipeline stages on assigned leads, and view notifications scoped to their assigned leads.
- **Admin (`ADMIN`)**: Store/CRM manager with full visibility over active leads, analytics cards, lead assignment/reassignment, staff management (create, edit, activate/deactivate, soft removal), customer soft removal, and store-wide notifications.

### Implemented Permissions Matrix

| Feature / Endpoint | Public | `SALES_STAFF` | `ADMIN` |
| :--- | :---: | :---: | :---: |
| View `/` (SSR) and `/enquiry` (SSG) | Yes | Yes | Yes |
| Submit public enquiry (`POST /api/public/enquiries`) | Yes | Yes | Yes |
| Staff login (`POST /api/auth/login` / `/api/session/login`) | No | Yes | Yes |
| View own session profile (`GET /api/auth/me`) | No (`401`) | Yes | Yes |
| Manage staff accounts (`GET/POST/PATCH/DELETE /api/users*`) | No (`401`) | No (`403`) | Yes |
| Create internal lead (`POST /api/leads`) | No (`401`) | Yes (auto-assigned to self) | Yes (optional assignee) |
| List & filter leads (`GET /api/leads`) | No (`401`) | Assigned active leads only | All active leads |
| View lead details & history (`GET /api/leads/:id`, `/history`) | No (`401`) | Assigned active only (`403` otherwise) | Yes (all active) |
| Edit customer contact / add follow-up (`PATCH /api/leads/:id`, `POST /:id/enquiries`) | No (`401`) | Assigned active only (`403` otherwise) | Yes (all active) |
| Update pipeline stage (`PATCH /api/leads/:id/stage`) | No (`401`) | Assigned active only (`403` otherwise) | Yes (all active) |
| Assign / reassign / unassign lead (`PATCH /api/leads/:id/assign`) | No (`401`) | No (`403`) | Yes |
| Soft-remove customer lead (`DELETE /api/leads/:id`) | No (`401`) | No (`403`) | Yes |
| List / read own notifications (`GET/PATCH /api/notifications*`) | No (`401`) | Own notifications only (`403` cross-user; redacted if lead removed/reassigned) | Own notifications only (`403` cross-user) |

---

## 6. System Architecture

![FreshMart System Architecture Diagram](./diagrams/Architecture-Diagram.png)

*(Editable sources: [`Architecture-Diagram.svg`](./diagrams/Architecture-Diagram.svg) · [`Architecture-Diagram.mmd`](./diagrams/Architecture-Diagram.mmd))*

### Implemented Layering

1. **Frontend & BFF (`frontend/`, Next.js 16 App Router, Port `3000`)**
   - **Public SEO Layer**: `src/app/page.js` (SSR `force-dynamic`) and `src/app/enquiry/page.js` (SSG) serve complete server-rendered HTML and SEO metadata. Interactive form submission is isolated to `src/components/EnquiryForm.jsx`.
   - **Next.js BFF Route Handlers (`src/app/api/`)**:
     - `POST /api/public/enquiries` proxies public enquiries cleanly to the backend runtime `API_URL`.
     - `POST /api/session/login`, `POST /api/session/logout`, `GET /api/session/me` manage `HttpOnly` `crm_session` and double-submit `crm_csrf` cookies.
     - `/api/crm/[...path]` validates allowed top segments (`leads`, `users`, `auth`, `notifications`), enforces `Origin`/`Host` + `x-csrf-token` on mutations, attaches `Authorization: Bearer <token>`, and clears cookies on `401` or revoked `403`.
   - **Protected CRM Interface**: SSR pages inspect session state via `getServerSession()` (`redirect('/login')` when unauthenticated), rendering `DashboardShell.jsx`, `NotificationBell.jsx`, `DashboardClient.jsx`, `LeadDetailClient.jsx`, and `UsersClient.jsx`.

2. **Backend REST API (`backend/`, Express.js 5, CommonJS, Port `5000`)**
   - **Middleware Stack**: `x-powered-by` disabled, HTTP security headers, `cors` restricted to `CORS_ORIGIN`, `express.json()`, endpoint rate limiters (`loginLimiter`, `publicEnquiryLimiter`), `authenticate` (JWT + DB status verification), `requireRole`, Zod `validate`, and centralized `errorHandler`.
   - **Layered Modules**: `routes/ -> controllers/ -> services/ -> config/prisma.js`.

3. **Relational Data Layer (PostgreSQL 17 + Prisma ORM `6.19.3`)**
   - **Tables**: `users`, `leads`, `enquiries`, `lead_stage_history`, and `notifications`.
   - Uses atomic `prisma.$transaction()` blocks, row locking (`SELECT ... FOR UPDATE`), unique constraints, `P2002` concurrency recovery, and `CHECK` constraints.

### Key Request Flows

#### Authentication & BFF Proxy Flow
1. User submits credentials on `/login` to Next.js `POST /api/session/login`.
2. Next.js calls Express `POST /api/auth/login`; Express checks `bcrypt` hash, active status (`isActive && !deletedAt`), and issues an HS256 JWT.
3. Next.js sets `HttpOnly` `crm_session` and readable `crm_csrf` cookies (`SameSite=Lax`, `Secure` on HTTPS/`COOKIE_SECURE=true`)—never exposing the JWT to browser JS.
4. Client components call `/api/crm/*` via `apiRequest()` with `x-csrf-token`.

#### Notification & Redaction Flow
1. Mutations (public new/repeat/returning enquiry, staff assignment/reassignment/unassignment, staff follow-up/stage update, customer removal) insert notification rows atomically inside the database transaction with deterministic `(userId, eventKey)` uniqueness (`skipDuplicates: true`).
2. `NotificationBell` polls `/api/crm/notifications/unread-count` every 30 seconds while `document.visibilityState === 'visible'` (plus refreshes on focus/open/mutation).
3. On `GET /api/notifications`, `serializeNotificationForActor` dynamically verifies whether the recipient still holds access to the referenced lead (`ADMIN` and lead not deleted, OR `SALES_STAFF` currently assigned to that active lead). If not, customer names are redacted and `leadId`/`enquiryId` are withheld (`canAccessLead: false`).
