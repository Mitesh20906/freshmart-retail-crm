# Test & Build Verification Evidence

Verified genuine PowerShell terminal screenshots captured after final Phase 7/8 testing:

| Artifact | Verification Scope | Screenshot |
| :--- | :--- | :--- |
| **Backend Tests & Coverage** | `cd backend && npm.cmd run test:coverage` — **10/10 suites**, **61/61 tests passed**, `95.00%` statements, `83.55%` branches, `100%` functions, `95.14%` lines (`52.021s`) | [backend-test-results.png](./backend-test-results.png) |
| **Full-Stack E2E Checks** | `node scripts/e2e-verify.js` — **7/7 checks passed** across security headers, SSR/SSG, BFF proxy, notifications, RBAC, and soft-delete restoration | [full-stack-e2e-results.png](./full-stack-e2e-results.png) |
| **Frontend Production Build** | `cd frontend && npm.cmd run build` — Compiled cleanly (`0` errors; `/` dynamic SSR, `/enquiry` static SSG) | [production-build-results.png](./production-build-results.png) |
