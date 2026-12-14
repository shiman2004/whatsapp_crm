# Security Remediation Report — Stage 2

**Date:** 2026-12-14  
**Stage:** Stage 2 — Tenant Isolation, Company Authorization & IDOR Protection  
**Status:** COMPLETED (all Stage 2 acceptance criteria verified)

---

## 1. Executive Summary

All six Stage 2 findings (Findings A–F) were **CONFIRMED** in `backend/src/authorizationService.js`, `backend/src/appointmentRoutes.js`, and `backend/src/settingsRoutes.js`. Each was remediated with minimal, fail-closed, tenant-scoped enforcement and verified with a dedicated Stage 2 regression suite plus the full 35-suite backend test run (`35/35` passing) against `localhost:5432/crm_test`.

---

## 2. Finding Verification & Remediation Details

### Finding A — Company Membership Fail-Open (`authorizationService.js`)
- **Classification:** **CONFIRMED (High)**
- **Details:** `getActorCompanyMemberships()` returned `['RWC']` when `companyMembership.findMany` returned `0` rows (e.g., inactive or missing membership) or threw a DB error.
- **Fix:** Return `[]` when no active memberships exist; throw `AuthorizationError(503, 'AUTHZ_UNAVAILABLE', ...)` on DB error (and when DB is unavailable outside `NODE_ENV=test`).

### Finding B — Permission Override Fail-Open (`authorizationService.js`)
- **Classification:** **CONFIRMED (High)**
- **Details:** `resolveActorPermissionOverrides()` (and `resolveActorRoleInCompany()`) swallowed DB errors (`catch {}`), silently dropping explicit `deny` overrides and company-specific role assignments. Additionally, `overrides[row.permissionKey]` could overwrite an explicit `deny` with an `allow` depending on row order.
- **Fix:** Throw `AuthorizationError(503, 'AUTHZ_UNAVAILABLE', ...)` on DB error in both functions, and enforce explicit `deny` precedence when merging `'ALL'` and company-specific overrides.

### Finding C — Special `'ALL'` Company Authorization (`authorizationService.js`, `appointmentRoutes.js`)
- **Classification:** **CONFIRMED (High)**
- **Details:** `authorize()` skipped `!allowedCompanies.includes(requestedCompany)` whenever `requestedCompany === 'ALL'`, and `appointmentRoutes.js`'s `companyScope()` returned `null` (unrestricted) if a non-`super_admin` user had `company: 'ALL'`.
- **Fix:** Removed `requestedCompany !== 'ALL' &&` in `authorize()` so non-`super_admin` users require explicit `'ALL'` membership; removed `code === 'ALL' ? null : code` in `companyScope()`.

### Finding D — Appointment, Room, Schedule & Availability-Block Cross-Company IDOR (`appointmentRoutes.js`)
- **Classification:** **CONFIRMED (High)**
- **Details:** `PATCH/DELETE /api/rooms/:id`, `PATCH/DELETE /api/doctor-schedules/:id`, `DELETE /api/doctor-schedule-exceptions/:id`, `POST /api/appointments` (including `leadId` and `idempotencyKey` lookup), `PATCH /api/appointments/:id`, `POST /api/appointments/:id/reschedule`, `POST /api/appointments/:id/cancel`, `PATCH /api/appointments/:id/status`, and `GET/POST/DELETE /api/availability-blocks*` lacked `branches.company === scope` verification.
- **Fix:** Added `assertBranchInScope()` and `assertRecordBranchInScope()` helpers and enforced company-scope checks across all listed reads/mutations, target branch changes, `leadId`, and `idempotencyKey` lookups.

### Finding E — Unscoped Patient Search (`appointmentRoutes.js`)
- **Classification:** **CONFIRMED (High)**
- **Details:** `GET /api/patients/search` queried `public.customers` joined with `public.leads` without any `companyScope` filter.
- **Fix:** Scoped `LEFT JOIN public.leads` and the `WHERE` clause to `scope` (via `l.company = $n` or an appointment in a branch belonging to `scope`).

### Finding F — Custom-Field Values IDOR (`settingsRoutes.js`)
- **Classification:** **CONFIRMED (High)**
- **Details:** `GET/PUT /api/custom-fields/values/:entityType/:entityId` only checked `user?.id && user.active !== false` with no entity existence, company, or record-level permission check; `GET /api/custom-fields/definitions` also lacked company membership verification.
- **Fix:** Added entity lookup (`404` if missing) and company/record authorization (`authorize()` for `lead`, `getActorCompanyMemberships()` for `appointment`, `patient`, `student`, and `definitions`), failing closed with `503` on `AuthorizationError(503)`.

---

## 3. Files Changed
- `backend/src/authorizationService.js`
- `backend/src/appointmentRoutes.js`
- `backend/src/settingsRoutes.js`
- `backend/test-stage2-tenant-isolation-and-idor.test.js` (new)
- `backend/scripts/run-tests.js`
- `docs/SECURITY_REMEDIATION_MASTER_PLAN.md`
- `docs/SECURITY_REMEDIATION_STAGE2.md` (new)

---

## 4. Commands Executed & Test Results
1. `node scripts/run-tests.js test-stage2-tenant-isolation-and-idor.test.js` — **PASS (2.9s)**
2. `node scripts/run-tests.js` — **PASS (35/35 suites passed)** on isolated `localhost:5432/crm_test`.

---

## 5. Safety Confirmation
No deployment occurred, no production database was modified, Stage 1 changes and unrelated uncommitted user changes were preserved, and no secrets, tokens, or personal data were exposed.
