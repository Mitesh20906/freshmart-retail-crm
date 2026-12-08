# Test & Build Evidence Capture Guide

> Automated execution logs for backend tests, full-stack E2E verification, and the Next.js production build are verified in headless PowerShell subshells. Because genuine terminal screenshots must come directly from an actual interactive terminal window (never fabricated or rendered from text), capture the three screenshots below on your desktop terminal before final submission.

## Required Evidence Screenshots (`docs/evidence/`)

### 1. `backend-test-results.png`
Run in PowerShell from the repository root:
```powershell
cd backend
npm.cmd run test:coverage
```
Ensure the full summary showing `Test Suites: 10 passed, 10 total`, `Tests: 61 passed, 61 total`, and the Jest coverage table is visible in the terminal, then press `Win + Shift + S` and save as `docs/evidence/backend-test-results.png`.

### 2. `full-stack-e2e-results.png`
Run in PowerShell from the repository root:
```powershell
node scripts/e2e-verify.js
```
Ensure all `PASS: 1` through `PASS: 7` lines and `ALL FULL-STACK E2E CHECKS PASSED (7/7)` are visible, then capture and save as `docs/evidence/full-stack-e2e-results.png`.

### 3. `production-build-results.png`
Run in PowerShell from the repository root:
```powershell
cd frontend
npm.cmd run build
```
Ensure the compiled route table (`/` dynamic SSR, `/enquiry` static SSG, `/api/*`, `/dashboard/*`) is visible, then capture and save as `docs/evidence/production-build-results.png`.
