# Retail Lead & CRM Management System

A simple, secure, beginner-friendly CRM system built for a neighbourhood supermarket chain to capture customer enquiries across multiple channels (website, phone, WhatsApp, store visits), prevent duplicate leads, and track the sales pipeline.

> **Current Status**: **Phase 1 — Project Workspace Setup** (Backend health API + Minimal SSR Next.js frontend).

---

## Project Structure

```text
CRM Task-1/
├── docs/                  # Architecture, PRD, database, API, and roadmap documentation
├── backend/               # Node.js + Express.js REST API (CommonJS)
├── frontend/              # Next.js App Router frontend (JavaScript, SSR/SSG)
├── .gitignore             # Excludes node_modules, .env files, and build outputs
└── README.md
```

---

## Tech Stack (Phase 1 Active + Planned)

- **Frontend**: Next.js (App Router, JavaScript) — Port `3000`
- **Backend**: Node.js (`v24` LTS) + Express.js (CommonJS) — Port `5000`
- **Database** *(Upcoming Phases)*: PostgreSQL (`17.x`, Port `5432`) + Prisma ORM

---

## Prerequisites

- Node.js `v24.x` LTS (`npm.cmd` / `npx.cmd`)
- Git
- PostgreSQL `17.x` (used starting in Phase 2)

> **Windows PowerShell Note**: If bare `npm` is blocked by PowerShell script execution policy, use `npm.cmd` and `npx.cmd` as shown below.

---

## Environment Setup

1. **Backend environment variables** (`backend/.env`):
   Copy `backend/.env.example` to `backend/.env`:
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
   Default values:
   - `PORT=5000`
   - `NODE_ENV=development`
   - `CORS_ORIGIN=http://localhost:3000`

2. **Frontend environment variables** (`frontend/.env.local`):
   Copy `frontend/.env.example` to `frontend/.env.local`:
   ```powershell
   Copy-Item frontend\.env.example frontend\.env.local
   ```
   Default values:
   - `API_URL=http://localhost:5000`
   - `NEXT_PUBLIC_API_URL=http://localhost:5000`

*(Never commit `.env` or `.env.local` files to Git.)*

---

## Installation

Install dependencies in both folders (if not already installed):

```powershell
cd backend
npm.cmd install

cd ..\frontend
npm.cmd install
```

---

## Running in Development Mode

Open **two** PowerShell terminals:

### Terminal 1 — Start Backend (`http://localhost:5000`)
```powershell
cd backend
npm.cmd run dev
```
Verify health endpoint:
```powershell
Invoke-RestMethod http://localhost:5000/api/health
```

### Terminal 2 — Start Frontend (`http://localhost:3000`)
```powershell
cd frontend
npm.cmd run dev
```
Open `http://localhost:3000` in your browser. The page displays the **Backend Connection Status** (`Connected` when the backend is running).

---

## Running in Production Mode

### Backend
```powershell
cd backend
npm.cmd start
```

### Frontend
```powershell
cd frontend
npm.cmd run build
npm.cmd start
```

---

## Stopping the Applications

Press `Ctrl + C` in each terminal running the backend or frontend server.

---

## Planning Documentation

See [docs/README.md](./docs/README.md) for the complete PRD, database schema, duplicate-lead detection rules, API plan, and multi-phase roadmap.
