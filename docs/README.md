# Retail Lead & CRM Management System — Documentation Index

This `docs/` folder contains the complete specification, architecture, database schema, REST API reference, security verification, testing evidence, diagrams, and final internship submission checklist for **FreshMart Neighbourhood Supermarket — Stage 1 CRM**.

---

## Document Index

| File | Summary |
| :--- | :--- |
| [01-project-overview-and-prd.md](./01-project-overview-and-prd.md) | Business problem, solution, objectives, PRD, functional requirements (FR-1–FR-8), and non-functional requirements. |
| [02-roles-and-architecture.md](./02-roles-and-architecture.md) | Admin, Sales Staff, and Public permissions matrix (RBAC), system architecture diagram, Next.js BFF flow, and notification flow. |
| [03-database-and-deduplication.md](./03-database-and-deduplication.md) | 5-table PostgreSQL schema, ER diagram, SQL migrations, deduplication & concurrency rules, soft deletion, and returning-customer restoration. |
| [04-api-and-frontend-plan.md](./04-api-and-frontend-plan.md) | Implemented Express REST APIs, Next.js BFF endpoints, SSR/SSG public rendering strategy, UI screenshots, and repository folder structure. |
| [05-roadmap-testing-and-checklist.md](./05-roadmap-testing-and-checklist.md) | Phase delivery summary, Jest coverage (`61/61`) & E2E (`7/7`) report, security findings, requirements traceability matrix, and final submission checklist. |

---

## Visual Diagrams & Evidence

| Artifact | Location |
| :--- | :--- |
| **Database ER Diagram** | [ER-Diagram.png](./diagrams/ER-Diagram.png) · [ER-Diagram.svg](./diagrams/ER-Diagram.svg) · [ER-Diagram.mmd](./diagrams/ER-Diagram.mmd) |
| **System Architecture Diagram** | [Architecture-Diagram.png](./diagrams/Architecture-Diagram.png) · [Architecture-Diagram.svg](./diagrams/Architecture-Diagram.svg) · [Architecture-Diagram.mmd](./diagrams/Architecture-Diagram.mmd) |
| **Test & Build Evidence Screenshots** | [backend-test-results.png](./evidence/backend-test-results.png) · [full-stack-e2e-results.png](./evidence/full-stack-e2e-results.png) · [production-build-results.png](./evidence/production-build-results.png) · [Capture Guide](./evidence/README.md) |
| **Website Demo Screenshots (8 screens)** | [01-public-homepage.png](./screenshots/01-public-homepage.png) · [02-customer-enquiry-form.png](./screenshots/02-customer-enquiry-form.png) · [03-staff-login-page.png](./screenshots/03-staff-login-page.png) · [04-admin-dashboard.png](./screenshots/04-admin-dashboard.png) · [05-notification-dropdown.png](./screenshots/05-notification-dropdown.png) · [06-lead-details-page.png](./screenshots/06-lead-details-page.png) · [07-staff-management-page.png](./screenshots/07-staff-management-page.png) · [08-sales-staff-dashboard.png](./screenshots/08-sales-staff-dashboard.png) |

---

## Implemented Summary vs. Internship Brief

| Deliverable | Implemented Solution |
| :--- | :--- |
| **Multi-Source Lead Capture** | Public website enquiries (`POST /api/public/enquiries`) + authenticated staff capture (`WEBSITE`, `PHONE`, `WHATSAPP`, `STORE_VISIT`). |
| **Duplicate-Lead Rules** | `normalizePhone` + `normalizeEmail`, PostgreSQL `UNIQUE` indexes, `SELECT ... FOR UPDATE`, `P2002` recovery, and non-merging `409` cross-lead conflict protection. |
| **Pipeline & History** | 6 stages (`NEW`, `CONTACTED`, `INTERESTED`, `NEGOTIATION`, `WON`, `LOST`) tracked atomically in `lead_stage_history` including customer removal & returning restoration events. |
| **RBAC & Data Isolation** | `ADMIN` (global leads, staff CRUD/soft-delete, assignments, customer removal) vs. `SALES_STAFF` (assigned leads only) enforced at Express middleware + service + notification layers. |
| **Relational Schema & Seeds** | PostgreSQL 17 + Prisma 6.19.3 across 5 tables (`users`, `leads`, `enquiries`, `lead_stage_history`, `notifications`), 3 SQL migrations, and idempotent `seed.js`. |
| **Public Pages (SSR/SSG)** | Homepage `/` rendered via SSR (`force-dynamic`), `/enquiry` rendered via SSG with SEO metadata and `robots.js`. |
| **Automated Tests & Build** | 10 suites / 61 passing tests (`95.00%` stmt / `100%` fn coverage), 7/7 E2E checks (`scripts/e2e-verify.js`), and Next.js production build. |
