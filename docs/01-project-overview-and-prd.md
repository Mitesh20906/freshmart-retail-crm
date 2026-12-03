# Sections 1–4: Project Overview, PRD, Functional & Non-Functional Requirements

---

## 1. Project Overview

### What Are We Building?
The **Retail Lead & CRM Management System** is a Customer Relationship Management (CRM) platform built for a **neighbourhood supermarket chain**.

In day-to-day operations, customers ask about bulk orders, home delivery, loyalty memberships, or store products through four channels:
1. **Website** (online enquiry form)
2. **Phone calls** (staff enters details)
3. **WhatsApp** (staff manually enters enquiries received on store WhatsApp)
4. **Physical store visits** (staff logs walk-in enquiries)

When these enquiries are tracked in notebooks or spreadsheets, three problems happen:
- The same customer gets saved multiple times (**duplicate records**).
- Staff forget to follow up (**missed follow-ups**).
- Managers cannot see how many enquiries turn into actual sales (**no pipeline visibility**).

### Official Company Requirements vs. Proposed Scope

| Category | Details |
| :--- | :--- |
| **Official Company Requirements (Stage 1)** | - Build a CRM backend for a neighbourhood supermarket chain.<br>- Capture leads from multiple sources (`website`, `phone`, `whatsapp`, `store_visit`).<br>- Design relational schema and write database migrations.<br>- Build an authenticated REST or GraphQL API with input validation.<br>- Implement documented duplicate-lead detection rules.<br>- Track sales pipeline stages with full stage-change history.<br>- Enforce role-based access control (RBAC).<br>- Add automated tests and database seed data.<br>- Use SSR or SSG for all public pages (for SEO).<br>- Final deliverables: Repository link, ER diagram image, and test-run screenshot. |
| **Proposed Implementation Decisions** | - **REST API** (simpler for beginners and Supertest than GraphQL).<br>- **Minimal Next.js (JavaScript) frontend** strictly for public SEO enquiry submission and a simple internal demo dashboard (staff login, lead list, pipeline update, admin user/lead view).<br>- **No external integrations**: WhatsApp and phone calls are recorded manually by staff via a source dropdown—no real WhatsApp Business API or telephony integration.<br>- **Out of scope**: AI features, payment gateways, Redis caching, Docker containers, or advanced BI charts. |

---

## 2. Product Requirements Document (PRD)

### 2.1 Problem Statement
A neighbourhood supermarket chain receives customer enquiries across website forms, phone calls, WhatsApp messages, and in-store visits. Without a centralized CRM backend, duplicate leads are created, follow-ups are missed, and sales progress cannot be tracked reliably.

### 2.2 Product Goal & Success Metrics
Build a **simple, secure, and reliable Stage 1 CRM backend** (with a minimal SSR/SSG Next.js frontend) that:
1. Centralizes all customer enquiries into a single PostgreSQL database.
2. Prevents duplicate `Lead` records using phone/email normalization and database-level concurrency protection.
3. Tracks every lead across six sales stages (`New` -> `Contacted` -> `Interested` -> `Negotiation` -> `Won` / `Lost`) with an immutable audit history.
4. Enforces strict role boundaries between **Admin**, **Sales Staff**, and **Public Customers**.

### 2.3 Target Personas
1. **Public Customer**: A local shopper or business (e.g., catering/office pantry buyer) visiting the supermarket website to submit an enquiry without logging in.
2. **Sales Staff**: Supermarket sales/customer-service staff who log phone/WhatsApp/walk-in enquiries and follow up on leads assigned to them.
3. **Admin (Store / CRM Manager)**: Manages staff accounts, monitors all incoming leads (including unassigned website enquiries), assigns leads to sales staff, and reviews pipeline history.

### 2.4 In-Scope vs. Out-of-Scope

| In Scope (Stage 1) | Out of Scope (Explicitly Excluded) |
| :--- | :--- |
| Relational PostgreSQL schema + Prisma migrations + seed script | Real WhatsApp / SMS / Email sending integrations |
| Express.js REST API with JWT auth, bcrypt hashing, and Zod validation | Payment processing, invoicing, or inventory management |
| Lead deduplication (normalized phone/email + concurrent request safety) | AI lead scoring, chatbots, or advanced analytics dashboards |
| Sales pipeline stage updates + immutable stage-change history | Docker, Redis, microservices, or message queues |
| RBAC (`ADMIN`, `SALES_STAFF`, `Public`) | Public customer self-service login/accounts |
| Automated unit & integration tests (Jest + Supertest) | Complex frontend UI styling or mobile apps |
| Minimal Next.js (JS) frontend with SSR/SSG for public pages | Multi-tenant SaaS billing |

---

## 3. Functional Requirements

> Requirements marked **[Official]** come directly from the company task; requirements marked **[Proposed]** are our concrete design specifications to implement them cleanly.

### FR-1: Authentication & Staff Account Management
- **FR-1.1 [Proposed]**: Staff (`ADMIN` and `SALES_STAFF`) must log in using email and password (`POST /api/auth/login`) and receive a signed JWT token.
- **FR-1.2 [Proposed]**: Passwords must be hashed using `bcrypt` before saving to the database and never returned in API responses.
- **FR-1.3 [Proposed]**: `ADMIN` can create, list, update role/status (activate/deactivate) of staff accounts.
- **FR-1.4 [Proposed]**: Deactivated (`isActive = false`) staff accounts cannot log in or use existing tokens.

### FR-2: Multi-Source Lead Capture
- **FR-2.1 [Official]**: Public customers can submit an enquiry from the public website without creating an account (`source = WEBSITE`).
- **FR-2.2 [Official]**: Authenticated `ADMIN` and `SALES_STAFF` can manually record leads received via `WEBSITE`, `PHONE`, `WHATSAPP`, or `STORE_VISIT`.
- **FR-2.3 [Official]**: All incoming lead data (name, phone, optional email, source, enquiry message) must be validated before processing (using Zod).

### FR-3: Duplicate-Lead Detection & Handling
- **FR-3.1 [Official]**: Before creating a lead, the system must normalize the customer's phone number and email address and check for existing matches.
- **FR-3.2 [Proposed]**: If a matching lead already exists, the system must **not** create a duplicate row in `leads`. Instead, it logs the new enquiry details under the existing lead in an `enquiries` table so no message or source history is lost.
- **FR-3.3 [Proposed]**: Simultaneous (concurrent) requests with the same phone or email must not create duplicate leads (enforced via PostgreSQL `UNIQUE` constraints and Prisma transaction error handling).

### FR-4: Lead Assignment & Access Scoping
- **FR-4.1 [Proposed]**: `ADMIN` can view all leads (including unassigned website leads) and assign/reassign any lead to an active staff member.
- **FR-4.2 [Proposed]**: `SALES_STAFF` can view and manage only **permitted leads**—defined as leads assigned to them (`assignedToId === currentUser.id`). When a `SALES_STAFF` user creates a lead, it is automatically assigned to them.

### FR-5: Sales Pipeline & Stage History
- **FR-5.1 [Proposed]**: Every new lead starts in stage `NEW`.
- **FR-5.2 [Proposed]**: Permitted users (`ADMIN` for any lead, `SALES_STAFF` for assigned leads) can update a lead's stage across the six stages: `NEW`, `CONTACTED`, `INTERESTED`, `NEGOTIATION`, `WON`, `LOST`.
- **FR-5.3 [Official + Proposed]**: Every stage change (including initial creation) must automatically record an entry in `lead_stage_history` containing:
  - `previousStage` (null on initial creation)
  - `newStage`
  - `changedById` (the responsible staff user, or `null` for public website creation)
  - `changedAt` (timestamp)
  - optional `note`
- **FR-5.4 [Proposed]**: Updating a lead to the exact same stage it is already in should be rejected (or ignored without creating fake history) so the audit log stays accurate.

### FR-6: Public Pages & SEO
- **FR-6.1 [Official]**: All public-facing pages (supermarket landing page and public enquiry page) must use Next.js Server-Side Rendering (SSR) or Static Site Generation (SSG) so search engines can index full HTML content.

---

## 4. Non-Functional Requirements

| Category | Requirement | Implementation Approach |
| :--- | :--- | :--- |
| **Security [Official + Proposed]** | Protect internal CRM data from unauthorized access and common web vulnerabilities. | - JWT authentication on all `/api/*` internal routes.<br>- Strict RBAC middleware + ownership checks.<br>- `bcrypt` password hashing (cost factor 10+).<br>- Helmet security headers & strict CORS policy allowing only the Next.js frontend origin.<br>- Public endpoint returns generic confirmation without leaking internal lead data. |
| **Data Integrity & Concurrency [Official + Proposed]** | Prevent corrupted references and race-condition duplicates. | - PostgreSQL foreign keys & `NOT NULL` / `UNIQUE` constraints.<br>- Prisma `$transaction` for atomic lead + enquiry + initial history creation.<br>- Catch PostgreSQL unique violation (`P2002`) during concurrent requests. |
| **Validation & Error Handling [Official]** | Reject bad data clearly and consistently. | - Zod schemas on every request body, query, and route param.<br>- Centralized Express error handler returning clean JSON `{ success: false, message, errors }`. |
| **Maintainability [Proposed]** | Beginner-friendly, clean code that is easy to test and explain. | - Layered Express architecture (`routes -> controllers -> services -> prisma`).<br>- CommonJS in backend for trouble-free Jest + Supertest testing.<br>- Consistent naming and clear README setup instructions. |
| **SEO & Performance [Official]** | Public pages must be fast and crawlable by search engines. | - Next.js SSG/SSR for public pages with `<title>` and `<meta name="description">` metadata.<br>- Database indexes on `normalizedPhone`, `normalizedEmail`, `currentStage`, and `assignedToId`. |
| **Testability [Official]** | Automated verification of core rules before submission. | - Jest + Supertest integration tests running against a dedicated test PostgreSQL database (never touching dev/prod data). |
