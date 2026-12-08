# Sections 9–11: REST APIs, BFF Proxy, SSR/SSG Rendering & Folder Structure

---

## 9. Implemented REST API Reference

Base URL (backend development): `http://localhost:5000/api`  
Envelope format:
- Success: `{ "success": true, "message": "...", "data": { ... } }`
- Error: `{ "success": false, "message": "...", "errors": [...] }`

### 9.1 Health & Public Endpoints (No JWT Required)

| Method | Endpoint | Rate Limit / Guard | Behavior | Codes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Express liveness status (`status: "ok"`). | `200` |
| `GET` | `/api/health/db` | Public | Runs `SELECT 1` on PostgreSQL via Prisma (`database: "connected"`). | `200`, `503` |
| `POST` | `/api/public/enquiries` | `publicEnquiryLimiter` (`20/15m`) + Zod | Forces `source = WEBSITE`; deduplicates, restores removed customer, or rejects `409` conflict without leaking customer existence. | `201`, `400`, `409`, `429` |

### 9.2 Authentication Endpoints

| Method | Endpoint | Access | Behavior | Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Public (`loginLimiter`: `15/15m`) | Validates `email` + `password` via `bcrypt`, rejects removed/inactive users (`403`), returns `{ token, user }`. | `200`, `400`, `401`, `403`, `429` |
| `GET` | `/api/auth/me` | `ADMIN`, `SALES_STAFF` | Returns authenticated active user profile from JWT + DB check. | `200`, `401`, `403` |

### 9.3 Staff User Management Endpoints (`ADMIN` Only)

| Method | Endpoint | Behavior | Codes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/users` | Lists non-deleted staff (`?role=&isActive=`), excluding `passwordHash`. | `200`, `400`, `401`, `403` |
| `POST` | `/api/users` | Creates `ADMIN` or `SALES_STAFF` user with hashed password (`bcrypt` cost 10). | `201`, `400`, `401`, `403`, `409` |
| `PATCH` | `/api/users/:id` | Updates `name`, `role`, or `isActive`; prevents self-deactivation or removing last active Admin. | `200`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/users/:id` | Soft-deletes user (`deletedAt`, `deletedById`, `isActive: false`), unassigns their leads cleanly, preserves email uniqueness & audit history. | `200`, `400`, `401`, `403`, `404` |

### 9.4 Leads, Follow-ups, Pipeline & Removal Endpoints

| Method | Endpoint | Access | Behavior | Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/leads` | `ADMIN`, `SALES_STAFF` | Multi-source lead capture (`WEBSITE`, `PHONE`, `WHATSAPP`, `STORE_VISIT`); `SALES_STAFF` auto-assigns to self. | `200`, `201`, `400`, `401`, `403`, `409` |
| `GET` | `/api/leads` | `ADMIN`, `SALES_STAFF` | Paginated active leads sorted by `lastEnquiryAt DESC, id DESC`, attaching per-user `unreadEnquiryCount`. Filters: `?page=&limit=&search=&stage=&source=&assignedToId=`. | `200`, `400`, `401` |
| `GET` | `/api/leads/:id` | `ADMIN`, `SALES_STAFF` (assigned) | Full active lead details, enquiries, and assignee status (`Inactive` / `Removed`). `403` if unassigned to staff. | `200`, `401`, `403`, `404` |
| `PATCH` | `/api/leads/:id` | `ADMIN`, `SALES_STAFF` (assigned) | Updates `fullName`, `phone`, `email` with conflict checks. | `200`, `400`, `401`, `403`, `404`, `409` |
| `POST` | `/api/leads/:id/enquiries` | `ADMIN`, `SALES_STAFF` (assigned) | Logs follow-up enquiry, updates `lastEnquiryAt`, and alerts active Admins when logged by `SALES_STAFF`. | `201`, `400`, `401`, `403`, `404` |
| `PATCH` | `/api/leads/:id/assign` | `ADMIN` only | Assigns/reassigns to active `SALES_STAFF` or unassigns (`null`); sends `LEAD_ASSIGNED`, `LEAD_REASSIGNED`, or `LEAD_UNASSIGNED` notifications. | `200`, `400`, `401`, `403`, `404` |
| `PATCH` | `/api/leads/:id/stage` | `ADMIN`, `SALES_STAFF` (assigned) | Atomic transition (`NEW`..`LOST`), rejects no-op (`400`), records `lead_stage_history`, notifies active Admins on staff updates. | `200`, `400`, `401`, `403`, `404` |
| `GET` | `/api/leads/:id/history` | `ADMIN`, `SALES_STAFF` (assigned) | Chronological immutable pipeline stage history. | `200`, `401`, `403`, `404` |
| `DELETE` | `/api/leads/:id` | `ADMIN` only | Soft-removes active customer (`deletedAt`, `deletedById`, `lastRemovedAt`, unassigns `assignedToId`), preserves enquiries/history, notifies previous assignee (`CUSTOMER_REMOVED`). | `200`, `401`, `403`, `404` |

### 9.5 Notifications Endpoints (`ADMIN`, `SALES_STAFF`)

| Method | Endpoint | Behavior | Codes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications` | Paginated notifications (`?page=&limit=`) for `req.user.id`, with `unreadCount` and dynamic redaction (`canAccessLead`, `inaccessibleReason`) if lead was removed or reassigned. | `200`, `400`, `401` |
| `GET` | `/api/notifications/unread-count` | Fast `{ unreadCount }` check for `NotificationBell` polling. | `200`, `401` |
| `PATCH` | `/api/notifications/:id/read` | Marks single notification read (`403` if owned by another user). | `200`, `400`, `401`, `403`, `404` |
| `PATCH` | `/api/notifications/read-all` | Marks all notifications read for current user (`unreadCount: 0`). | `200`, `401` |
| `PATCH` | `/api/notifications/lead/:leadId/read` | Marks unread public-enquiry notifications for `:leadId` read for current user only (`403` if not permitted). | `200`, `400`, `401`, `403`, `404` |

### 9.6 Next.js BFF Proxy Routes (`frontend/src/app/api/`)

| Method(s) | Route | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/public/enquiries` | Same-origin server proxy forwarding public enquiries to `${API_URL}/api/public/enquiries`. |
| `POST` | `/api/session/login` | Authenticates with backend and sets `HttpOnly` `crm_session` + `crm_csrf` cookies. |
| `POST` | `/api/session/logout` | Verifies `Origin`/`Host` and CSRF (when present), then clears session & CSRF cookies (`maxAge: 0`). |
| `GET` | `/api/session/me` | Validates session via backend `/api/auth/me` or clears stale cookies (`401`). |
| `GET, POST, PATCH, PUT, DELETE` | `/api/crm/[...path]` | Allowlists top segments (`leads`, `users`, `auth`, `notifications`), verifies CSRF on mutations, injects `Bearer JWT`, and auto-clears revoked sessions. |

---

## 10. Frontend Pages & SSR / SSG Rendering Strategy

| Route | Audience | Rendering Mode (Next.js 16) | Verified Behavior |
| :--- | :--- | :--- | :--- |
| `/` | Public | **SSR** (`export const dynamic = 'force-dynamic'`) | Server-rendered supermarket homepage with SEO `<title>` / `<meta>` metadata, `BackendStatus` connectivity indicator, and hero photography. |
| `/enquiry` | Public | **SSG** (`○ Static` prerendered shell + client `EnquiryForm.jsx`) | Instant prerendered SEO HTML shell; form submits via `/api/public/enquiries` without customer login. |
| `/login` | Staff | **SSR** (`force-dynamic`, `robots: noindex`) | Checks `getServerSession()`, redirects authenticated staff directly to `/dashboard`, otherwise renders `LoginForm.jsx`. |
| `/dashboard` | Admin / Staff | **SSR Guard + Client UI** (`DashboardClient.jsx`) | Server redirects unauthenticated requests (`307 /login`); shows KPI pipeline cards, filter bar, `New` unread enquiry badge, Admin `Remove` modal, and `NotificationBell`. |
| `/dashboard/leads/[id]` | Admin / Staff | **SSR Guard + Client UI** (`LeadDetailClient.jsx`) | Auto-marks user's unread enquiry alerts for that lead read on load; supports Edit Customer, Add Follow-up, Update Status, Reassign Staff, Enquiries list, and collapsed Status History. |
| `/dashboard/users` | Admin only | **SSR Guard + Client UI** (`UsersClient.jsx`) | Server enforces `ADMIN` role; lists staff, adds new staff, toggles Active/Inactive, and safely soft-removes staff accounts. |

---

## 11. Website Demo Screenshots (Isolated Test Environment)

All screenshots below were captured in `http://localhost:3001` backed by `retail_crm_test` using fictional demonstration records only (`0` real customer details, passwords, or tokens exposed):

| Screen | Screenshot |
| :--- | :--- |
| Public Storefront Homepage (`/`, SSR) | [01-public-homepage.png](./screenshots/01-public-homepage.png) |
| Customer Enquiry Form (`/enquiry`, SSG) | [02-customer-enquiry-form.png](./screenshots/02-customer-enquiry-form.png) |
| Staff CRM Login (`/login`) | [03-staff-login-page.png](./screenshots/03-staff-login-page.png) |
| Admin Dashboard (Pipeline KPIs, Filters, `New` Badges, `Remove`) | [04-admin-dashboard.png](./screenshots/04-admin-dashboard.png) |
| Role-Based Notification Dropdown (`Mark All as Read`) | [05-notification-dropdown.png](./screenshots/05-notification-dropdown.png) |
| Lead Details Page (Follow-ups, Stages, Status History) | [06-lead-details-page.png](./screenshots/06-lead-details-page.png) |
| Staff Management Page (Admin-only Lifecycle & Soft Removal) | [07-staff-management-page.png](./screenshots/07-staff-management-page.png) |
| Sales Staff Dashboard (Scoped Assigned Leads & Isolated Unread Count) | [08-sales-staff-dashboard.png](./screenshots/08-sales-staff-dashboard.png) |

---

## 12. Implemented Repository Folder Structure

```text
CRM Task-1/
├── backend/
│   ├── prisma/ (schema.prisma, seed.js, migrations/*)
│   ├── src/
│   │   ├── config/ (env.js, prisma.js)
│   │   ├── controllers/ (auth, lead, notification, public, user)
│   │   ├── middleware/ (auth, error, rateLimit, role, validate)
│   │   ├── routes/ (index, auth, lead, notification, public, user)
│   │   ├── services/ (auth, lead, notification, user)
│   │   ├── utils/ (AppError, jwt, normalize)
│   │   ├── validators/ (auth, lead, notification, user)
│   │   ├── app.js
│   │   └── server.js
│   └── tests/ (jest.env.js, setup.js, unit/*, integration/*)
├── frontend/
│   ├── public/images/freshmart-groceries.jpg
│   ├── src/app/ (page.js, layout.js, globals.css, robots.js, enquiry/, login/, dashboard/, api/)
│   ├── src/components/ (BackendStatus, DashboardClient, DashboardShell, EnquiryForm, LeadDetailClient, LoginForm, NotificationBell, PublicNav, StageBadge, UsersClient)
│   ├── src/lib/ (auth-server.js, csrf-client.js, format.js)
│   └── next.config.js
├── scripts/
│   └── e2e-verify.js
├── docs/
│   ├── diagrams/ (ER-Diagram.{png,svg,mmd}, Architecture-Diagram.{png,svg,mmd})
│   ├── evidence/README.md
│   ├── screenshots/ (01..08 *.png)
│   └── 01..05 markdown docs
└── README.md
```
