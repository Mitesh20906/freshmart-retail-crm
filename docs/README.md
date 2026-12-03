# Retail Lead & CRM Management System — Planning Documentation

Welcome! This `docs/` folder contains the complete architecture, requirements, database design, API plan, and implementation roadmap for **Stage 1 — Backend Foundation** (plus the minimal SSR/SSG Next.js frontend) of the **Retail Lead & CRM Management System** for a neighbourhood supermarket chain.

> **Important Note on Conventions**
> Throughout these documents, every section clearly separates:
> - **Official Company Requirements**: Items explicitly mandated by the company task brief.
> - **Proposed Implementation Decisions**: Practical engineering choices recommended to fulfill the official requirements cleanly, securely, and in a beginner-friendly way.

---

## Document Index

| File | Sections Covered | Summary |
| :--- | :--- | :--- |
| [01-project-overview-and-prd.md](./01-project-overview-and-prd.md) | Sections 1 – 4 | Project overview, Product Requirements Document (PRD), functional requirements, and non-functional requirements. |
| [02-roles-and-architecture.md](./02-roles-and-architecture.md) | Sections 5 – 6 | User roles & permissions matrix (RBAC) and high-level system architecture. |
| [03-database-and-deduplication.md](./03-database-and-deduplication.md) | Sections 7 – 8 | Relational database schema, ER diagram, Prisma modeling decisions, and duplicate-lead detection & concurrency rules. |
| [04-api-and-frontend-plan.md](./04-api-and-frontend-plan.md) | Sections 9 – 11 | REST API endpoint specifications, Next.js frontend pages & SSR/SSG rendering strategy, and complete project folder structure. |
| [05-roadmap-testing-and-checklist.md](./05-roadmap-testing-and-checklist.md) | Sections 12 – 15 | Phase-by-phase implementation roadmap, Jest + Supertest testing strategy, acceptance criteria, final submission checklist, and assumptions/risks. |

---

## Quick Comparison: Official vs. Proposed

| Area | Official Company Requirement | Proposed Implementation Decision |
| :--- | :--- | :--- |
| **Core Scope** | Stage 1 CRM backend: capture multi-source leads, deduplicate, track sales pipeline with history, and enforce RBAC. | Express.js REST API + PostgreSQL + Prisma, paired with a minimal Next.js (JavaScript) frontend for public enquiries and staff demo. |
| **API Style** | Authenticated REST or GraphQL API with validation. | **REST API** with JSON responses and **Zod** schema validation. |
| **Deduplication** | Documented duplicate-lead detection rules. | Normalize phone & email; enforce DB unique constraints; store repeat enquiries in an `enquiries` table linked to the single `leads` record; handle concurrent requests with Prisma transactions + `P2002` conflict recovery. |
| **Pipeline** | Pipeline stages with history. | Six fixed stages (`NEW`, `CONTACTED`, `INTERESTED`, `NEGOTIATION`, `WON`, `LOST`) tracked in `lead_stage_history` with previous stage, new stage, user, and timestamp. |
| **RBAC** | Role-based access. | `ADMIN` (full access + staff management + lead assignment), `SALES_STAFF` (create leads + view/manage assigned leads), and unauthenticated `Public Customer` (enquiry submission only). |
| **Public Pages** | SSR or SSG for all public pages (SEO matters). | Next.js App Router with Server Components (`SSG` for landing/info pages, `SSR` for dynamic public pages if needed) and client-side form islands only for form submission. |
| **Final Submission** | Repository link, ER diagram image, test-run screenshot. | GitHub repository, exported PNG/SVG ER diagram (from Mermaid/dbdiagram/Prisma), and terminal screenshot of `npm test` passing. |
