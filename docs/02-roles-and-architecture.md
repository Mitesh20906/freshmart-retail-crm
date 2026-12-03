# Sections 5–6: User Roles, Permissions Matrix & System Architecture

---

## 5. User Roles and Permissions Matrix

### Role Definitions
- **Admin (`ADMIN`) [Proposed Role Enum]**: Supermarket manager / CRM administrator. Has full visibility across all leads, staff accounts, assignments, and stage history.
- **Sales Staff (`SALES_STAFF`) [Proposed Role Enum]**: Sales team member. Can create leads and manage only **permitted leads** (leads assigned to them).
- **Public Customer (`PUBLIC`) [Unauthenticated]**: Any visitor on the public supermarket website. Can view public pages and submit an enquiry without an account. Has zero access to internal CRM endpoints or data.

### Permissions Matrix

| Feature / Action | Public Customer | Sales Staff (`SALES_STAFF`) | Admin (`ADMIN`) | Status |
| :--- | :---: | :---: | :---: | :--- |
| View public home & enquiry pages (SSR/SSG) | Yes | Yes | Yes | **Official** |
| Submit public enquiry (`POST /api/public/enquiries`) | Yes | Yes (if unauth) | Yes (if unauth) | **Official** |
| Staff login (`POST /api/auth/login`) | No | Yes | Yes | **Proposed** |
| View own profile (`GET /api/auth/me`) | No | Yes | Yes | **Proposed** |
| Create/view/update/deactivate staff users | No | No (`403`) | Yes | **Official + Proposed** |
| Create internal lead (`phone`, `whatsapp`, `store_visit`, `website`) | No (`401`) | Yes (auto-assigned to self) | Yes (can optionally assign) | **Official + Proposed** |
| View **all** leads in the system | No (`401`) | No (sees assigned only) | Yes | **Official + Proposed** |
| View single lead details & enquiries | No (`401`) | Only if `assignedToId === me` (`403` otherwise) | Yes | **Proposed** |
| Update lead contact/basic details | No (`401`) | Only if `assignedToId === me` (`403` otherwise) | Yes | **Proposed** |
| Assign / reassign lead to a staff member | No (`401`) | No (`403`) | Yes | **Official** |
| Update lead pipeline stage (`NEW`..`LOST`) | No (`401`) | Only if `assignedToId === me` (`403` otherwise) | Yes | **Official + Proposed** |
| View lead pipeline history | No (`401`) | Only if `assignedToId === me` (`403` otherwise) | Yes | **Official + Proposed** |

> **Beginner Note on `401` vs. `403`:**
> - **`401 Unauthorized`**: "We don't know who you are" (missing, expired, or invalid JWT token).
> - **`403 Forbidden`**: "We know who you are, and your role/ownership does not allow this action" (e.g., Sales Staff trying to create another user or view a lead assigned to someone else).

---

## 6. System Architecture

### Architectural Pattern [Proposed Implementation Decision]
We will use a **clean 2-tier application + database architecture** inside a single Git repository (monorepo with two simple folders: `backend/` and `frontend/`):

1. **Frontend (`frontend/`) — Next.js (JavaScript)**
   - Serves **public SEO pages** directly from Next.js server rendering (`SSG`/`SSR`) so search engines receive complete HTML.
   - Provides a **minimal internal CRM demo UI** (Login page, Lead List, Lead Detail & Stage Update, Admin Staff & Assignment view) that communicates with the Express REST API using `fetch` + JWT.
2. **Backend (`backend/`) — Node.js + Express.js**
   - Acts as the single source of truth for business logic, validation, authentication, deduplication, and authorization.
   - Organized in a simple **3-layer pattern**:
     - **Routes & Middleware**: URL mapping, JWT auth (`authenticate`), role checks (`requireRole`), and Zod input validation (`validate`).
     - **Controllers**: Parse HTTP requests (`req.body`, `req.params`, `req.user`) and send clean HTTP status codes (`200`, `201`, `400`, `401`, `403`, `404`, `409`).
     - **Services**: Pure business logic (phone/email normalization, deduplication inside database transactions, pipeline stage transition + history logging, password hashing).
3. **Database — PostgreSQL + Prisma ORM**
   - Stores users, leads, enquiries, and stage history with strict foreign keys and unique constraints.
   - Prisma handles schema definition (`schema.prisma`), SQL migrations, and parameterized queries (preventing SQL injection).

### System Architecture Diagram

```mermaid
flowchart LR
    Customer["Public Customer (Browser / Search Engine)"]
    Staff["Admin & Sales Staff (Browser)"]

    subgraph Frontend["Next.js Frontend (JavaScript, Port 3000)"]
        PublicPages["Public Pages (SSG/SSR)<br/>/ and /enquiry"]
        DemoUI["Minimal Internal CRM UI<br/>/login and /dashboard"]
    end

    subgraph Backend["Express.js REST API (Node.js, Port 5000)"]
        AuthMW["Auth & RBAC Middleware<br/>(JWT + Role Check)"]
        ZodMW["Zod Validation Middleware"]
        Controllers["Controllers"]
        Services["Business Services<br/>(Deduplication, Pipeline, Auth)"]
    end

    subgraph DB["PostgreSQL Database"]
        Tables["users | leads | enquiries | lead_stage_history"]
    end

    Customer -->|"GET / , /enquiry (HTML via SSR/SSG)"| PublicPages
    Customer -->|"POST /api/public/enquiries"| ZodMW
    Staff -->|"Uses CRM UI"| DemoUI
    DemoUI -->|"HTTPS/JSON + Bearer JWT"| AuthMW
    AuthMW --> ZodMW
    ZodMW --> Controllers
    Controllers --> Services
    Services -->|"Prisma ORM (Transactions & Queries)"| Tables
```

### Request Flow Example (Creating a Lead)
1. Request hits `POST /api/leads` (staff) or `POST /api/public/enquiries` (public).
2. For `/api/leads`, `authenticate` verifies the JWT and loads the active user from PostgreSQL.
3. `validate(createLeadSchema)` runs **Zod** validation on `fullName`, `phone`, `email`, `source`, and `message`.
4. `leadService.createOrMergeLead()` normalizes `phone` and `email`.
5. Inside `prisma.$transaction()`, it checks for an existing `Lead` by `normalizedPhone` or `normalizedEmail`:
   - **If new**: inserts `Lead` (`currentStage = 'NEW'`), inserts initial `Enquiry`, and inserts initial `LeadStageHistory` (`fromStage = null`, `toStage = 'NEW'`).
   - **If duplicate**: inserts a new `Enquiry` linked to the existing `Lead` (and enriches missing email if applicable), without creating a duplicate `Lead`.
6. Controller returns a clean JSON response.
