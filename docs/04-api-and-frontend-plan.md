# Sections 9–11: REST API Endpoints, Frontend Rendering Strategy & Folder Structure

---

## 9. Proposed REST API Endpoints

### Official vs. Proposed API Design
- **Official Company Requirement**: Build an authenticated REST or GraphQL API with input validation, role-based access, deduplication, and pipeline stage history.
- **Proposed Implementation Decision**: RESTful JSON API hosted on Express (`http://localhost:5000/api`) with consistent JSON response envelopes:
  - Success: `{ "success": true, "message": "...", "data": ... }`
  - Error: `{ "success": false, "message": "...", "errors": [...] }`

### 9.1 Health & Public Endpoints (No JWT Required)

| Method | Endpoint | Access | Purpose & Behavior | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Simple health check returning `{ status: "ok", db: "connected" }` for monitoring/verification. | `200`, `500` |
| `POST` | `/api/public/enquiries` | Public | Public website enquiry submission (`source` forced to `WEBSITE`). Validates `fullName`, `phone`, optional `email`, `message` with Zod. Runs deduplication safely and returns generic privacy-safe confirmation (`409` without PII if phone and email match two different leads). | `201`, `400`, `409` |

### 9.2 Authentication Endpoints

| Method | Endpoint | Access | Purpose & Behavior | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Public | Validates `email` + `password`. Checks `isActive === true` and `bcrypt.compare`. Returns `{ token, user: { id, name, email, role } }`. | `200`, `400`, `401`, `403` |
| `GET` | `/api/auth/me` | `ADMIN`, `SALES_STAFF` | Returns the currently authenticated user's profile from the JWT. | `200`, `401` |

### 9.3 Staff User Management Endpoints (Admin Only)

| Method | Endpoint | Access | Purpose & Behavior | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/users` | `ADMIN` only | List all staff accounts (excludes `passwordHash`). Supports optional `?role=SALES_STAFF&isActive=true` filter. | `200`, `401`, `403` |
| `POST` | `/api/users` | `ADMIN` only | Create a new `ADMIN` or `SALES_STAFF` account. Validates email uniqueness, password strength, and role via Zod; hashes password with `bcrypt`. | `201`, `400`, `401`, `403`, `409` |
| `PATCH` | `/api/users/:id` | `ADMIN` only | Update staff `name`, `role`, or `isActive` status (e.g., deactivate staff). Prevents an Admin from accidentally deactivating themselves. | `200`, `400`, `401`, `403`, `404` |

### 9.4 Lead, Deduplication, Assignment & Pipeline Endpoints

| Method | Endpoint | Access | Purpose & Behavior | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/leads` | `ADMIN`, `SALES_STAFF` | Staff creates a lead from `WEBSITE`, `PHONE`, `WHATSAPP`, or `STORE_VISIT`. Runs normalization + deduplication. For `SALES_STAFF`, auto-assigns new leads to self. Returns `201` (new) or `200` (duplicate merged enquiry). | `200`, `201`, `400`, `401`, `409` |
| `GET` | `/api/leads` | `ADMIN`, `SALES_STAFF` | List leads with pagination (`?page=1&limit=20`) and filters (`?stage=NEW&source=WHATSAPP&search=98765`). **`ADMIN`** sees all leads; **`SALES_STAFF`** sees only `assignedToId === req.user.id`. | `200`, `400`, `401` |
| `GET` | `/api/leads/:id` | `ADMIN`, `SALES_STAFF` (assigned) | Get full lead details including ordered `enquiries` list and assigned user info. Returns `403` if `SALES_STAFF` does not own this lead. | `200`, `401`, `403`, `404` |
| `PATCH` | `/api/leads/:id` | `ADMIN`, `SALES_STAFF` (assigned) | Update lead basic info (`fullName`, `email`, `phone`—re-validating uniqueness). Returns `403` if `SALES_STAFF` does not own this lead. | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH` | `/api/leads/:id/assign` | `ADMIN` only | Assign or reassign a lead (`{ assignedToId }`, nullable to unassign). Validates target user exists and `isActive === true`. | `200`, `400`, `401`, `403`, `404` |
| `PATCH` | `/api/leads/:id/stage` | `ADMIN`, `SALES_STAFF` (assigned) | Update `currentStage` (`NEW`..`LOST`) with optional `note`. Runs inside `prisma.$transaction`: updates `leads.current_stage` AND inserts a row into `lead_stage_history`. Rejects no-op same-stage updates with `400`. | `200`, `400`, `401`, `403`, `404` |
| `GET` | `/api/leads/:id/history` | `ADMIN`, `SALES_STAFF` (assigned) | Return chronological `lead_stage_history` entries (`fromStage`, `toStage`, `changedBy`, `note`, `changedAt`). | `200`, `401`, `403`, `404` |

---

## 10. Frontend Pages and Their Rendering Strategy

### Official Requirement & Constraint
- **Official Constraint**: *"Server-side rendering or static generation for all public pages (SEO matters)."*
- **Development Principle**: *"Build only a minimal frontend required for demonstration and public enquiry submission."*

### Proposed Strategy: Next.js App Router (JavaScript)
In Next.js App Router (`src/app/`), **every page is a Server Component by default**. That means HTML is rendered on the server (SSG or SSR) before reaching the browser—search engines like Google see full headings, text, supermarket info, and SEO `<meta>` tags immediately. Only interactive parts (like the enquiry form submit button) use a small `'use client'` child component.

### Page Inventory

| Route | Audience | Rendering Strategy | Why This Strategy? | Features Included |
| :--- | :--- | :--- | :--- | :--- |
| `/` | Public Customer | **SSG (Static Site Generation)** — default static Server Component with Next.js `metadata` export | Supermarket overview, store locations, and enquiry CTA rarely change; SSG serves instant pre-rendered HTML with top SEO scores. | Store intro, services (bulk orders, home delivery), link to `/enquiry`, SEO title/description. |
| `/enquiry` | Public Customer | **SSR or SSG Server Component shell + Client Form Island** (we can set `export const dynamic = 'force-dynamic'` for explicit SSR or keep SSG shell) | Satisfies the **official SSR/SSG public page SEO requirement** while allowing the form (`EnquiryForm.jsx`) to `POST` to `/api/public/enquiries` and show validation/success messages. | Public enquiry form (Name, Phone, Email, Message) + confirmation message. |
| `/login` | Admin & Sales Staff | **Client-interactive page** (internal tool, `robots: noindex`) | Internal authentication page; does not need public SEO. | Email + password form calling `POST /api/auth/login`, stores JWT for demo session, redirects to `/dashboard`. |
| `/dashboard` | Admin & Sales Staff | **Client-rendered (`'use client'`)** (internal tool, `robots: noindex`) | Needs dynamic authenticated API calls (`Authorization: Bearer <token>`) to Express backend. | Minimal demo UI: filterable lead list, "+ Add Lead" modal/form (Phone/WhatsApp/Store Visit), stage badge. |
| `/dashboard/leads/[id]` | Admin & Sales Staff | **Client-rendered (`'use client'`)** | Shows live lead details, enquiries timeline, stage update dropdown + note, stage history table, and (for Admin) staff assignment dropdown. | View enquiries, update pipeline stage, view stage history, Admin assign lead. |
| `/dashboard/users` | Admin only | **Client-rendered (`'use client'`)** | Minimal Admin demo screen to create/view/toggle `SALES_STAFF` accounts. | Staff table + "Create Staff User" form. |

> **SEO Note**: We will include `robots.txt` / metadata `noindex` on `/login` and `/dashboard/*` so search engines index only the public SSR/SSG pages (`/` and `/enquiry`).

---

## 11. Project Folder Structure

A clean, beginner-friendly monorepo layout keeping `backend/` and `frontend/` separated inside the root repository:

```text
retail-lead-crm/                   (or current workspace root)
├── docs/                          # Planning & architecture documentation (current folder)
│   ├── README.md
│   ├── 01-project-overview-and-prd.md
│   ├── 02-roles-and-architecture.md
│   ├── 03-database-and-deduplication.md
│   ├── 04-api-and-frontend-plan.md
│   └── 05-roadmap-testing-and-checklist.md
│
├── backend/                       # Express.js + Prisma REST API (CommonJS)
│   ├── prisma/
│   │   ├── schema.prisma          # Database models, enums, relations, constraints
│   │   ├── migrations/            # Prisma SQL migrations
│   │   └── seed.js                # Sample Admin, Sales Staff, Leads, Enquiries, History
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.js             # Validated environment variables
│   │   │   └── prisma.js          # Shared PrismaClient instance
│   │   ├── middleware/
│   │   │   ├── auth.middleware.js # JWT verification & active-user check
│   │   │   ├── role.middleware.js # RBAC role check (ADMIN / SALES_STAFF)
│   │   │   ├── validate.middleware.js # Zod schema validator middleware
│   │   │   └── error.middleware.js    # Centralized error handler (Zod, Prisma P2002, AppError)
│   │   ├── utils/
│   │   │   ├── AppError.js        # Custom operational error class with HTTP statusCode
│   │   │   ├── normalize.js       # Phone & email normalization helpers
│   │   │   └── jwt.js             # Sign & verify JWT helpers
│   │   ├── validators/
│   │   │   ├── auth.validator.js
│   │   │   ├── user.validator.js
│   │   │   └── lead.validator.js
│   │   ├── services/
│   │   │   ├── auth.service.js
│   │   │   ├── user.service.js
│   │   │   └── lead.service.js    # Deduplication, concurrency recovery, assignment, stage history
│   │   ├── controllers/
│   │   │   ├── auth.controller.js
│   │   │   ├── user.controller.js
│   │   │   └── lead.controller.js
│   │   ├── routes/
│   │   │   ├── index.js           # Mounts /health, /public, /auth, /users, /leads
│   │   │   ├── public.routes.js
│   │   │   ├── auth.routes.js
│   │   │   ├── user.routes.js
│   │   │   └── lead.routes.js
│   │   ├── app.js                 # Express app setup (exported for Supertest without app.listen)
│   │   └── server.js              # Entry point calling app.listen(PORT)
│   ├── tests/
│   │   ├── setup.js               # Test DB cleanup & helper utilities
│   │   ├── unit/
│   │   │   └── normalize.test.js  # Unit tests for phone/email normalization
│   │   └── integration/
│   │       ├── auth.test.js       # Login, /me, inactive user tests
│   │       ├── users.test.js      # Admin user management & RBAC 403 tests
│   │       ├── publicEnquiry.test.js # Public submission & privacy-safe dedup tests
│   │       ├── leadsDeduplication.test.js # Multi-source dedup & Promise.all concurrency test
│   │       └── pipelineHistory.test.js    # Stage transitions, history audit, RBAC scoping
│   ├── .env.example
│   ├── jest.config.js
│   └── package.json
│
├── frontend/                      # Minimal Next.js (JavaScript, App Router) frontend
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.js          # Root layout + default metadata
│   │   │   ├── page.js            # Public home page (SSG)
│   │   │   ├── enquiry/
│   │   │   │   └── page.js        # Public enquiry page (SSR/SSG shell)
│   │   │   ├── login/
│   │   │   │   └── page.js        # Staff login page
│   │   │   └── dashboard/
│   │   │       ├── page.js        # Minimal CRM lead list & quick-create
│   │   │       ├── leads/
│   │   │       │   └── [id]/
│   │   │       │       └── page.js # Lead detail, stage update, history, assignment
│   │   │       └── users/
│   │   │           └── page.js    # Admin staff management page
│   │   ├── components/
│   │   │   ├── EnquiryForm.jsx    # Client component for /enquiry
│   │   │   ├── Navbar.jsx
│   │   │   └── StageBadge.jsx
│   │   └── lib/
│   │       └── api.js             # Small fetch wrapper calling Express API
│   ├── .env.example
│   └── package.json
│
├── .gitignore
└── README.md                      # Setup, env vars, migration, seed, test & run instructions
```
