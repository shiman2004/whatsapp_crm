# Security Remediation Report — Stage 3

**Date:** 2026-12-14  
**Stage:** Stage 3 — Password/PIN Exposure and Staff Authorization  
**Status:** COMPLETED (all Stage 3 acceptance criteria verified)

---

## 1. Executive Summary

All Stage 3 findings were **CONFIRMED** in `backend/src/legacyServer.js` (and `backend/src/staffRoutes.js` / `frontend/src/context/CrmContext.tsx`):
1. `GET /api/coordinators` was exempted in `isPublicRoute()`, allowing unauthenticated enumeration of the active staff directory.
2. `POST /api/coordinators` returned the newly created user's plaintext `pin` in the HTTP JSON response.
3. `PUT/PATCH/POST /api/coordinators` and `/api/users/` called `prisma.user.update` without a `select` clause, leaking `password` and `pin` scrypt hashes in both HTTP responses and `COORDINATOR_UPDATED` SSE broadcasts, and did not revoke active sessions on credential updates.
4. `PATCH/PUT/POST /api/admin/super-admins/:id` did not revoke active sessions on password/PIN change or deactivation, and its in-memory fallback returned/broadcast `CANONICAL_USERS[memIdx]` without stripping `password` and `pin`.

All defects were remediated and verified with a new Stage 3 regression suite plus the full 36-suite backend test run (`36/36` passing) against `localhost:5432/crm_test`.

---

## 2. Files Changed & Exact Remediation Details

| File | Change |
|---|---|
| `backend/src/legacyServer.js` | 1. Removed `pathname === '/api/coordinators'` from `isPublicRoute()`.<br>2. Removed plaintext `pin` from `POST /api/coordinators` response (`safeUserPayload`).<br>3. Added explicit `select` (omitting `password` and `pin`) to `prisma.user.update` in `PUT/PATCH/POST /api/coordinators` & `/api/users/`, sanitized fallback DTOs for HTTP & SSE (`COORDINATOR_UPDATED`), and added `session_version` bump + `user_sessions` revocation on password/PIN updates.<br>4. Added `session_version` bump + `user_sessions` revocation on password/PIN change or deactivation in `PATCH/PUT/POST /api/admin/super-admins/:id`, and stripped `password`/`pin` in its memory fallback. |
| `backend/src/staffRoutes.js` | Added explicit `select` to `prisma.user.findMany` in `GET /api/coordinators` so internal security columns are not fetched. |
| `frontend/src/context/CrmContext.tsx` | Updated `refreshStaffUsers` to send `Authorization: Bearer <token>` when fetching `/api/coordinators`. |
| `backend/test-stage3-credentials-and-staff-auth.test.js` | Added regression tests for unauthenticated `/api/coordinators` rejection (`401`), plaintext PIN/hash omission in HTTP & SSE payloads, and session revocation after staff/super-admin credential updates. |
| `backend/scripts/run-tests.js` | Registered `test-stage3-credentials-and-staff-auth.test.js` in `ALL_SUITES`. |

---

## 3. Commands Executed & Actual Test Results
1. `node scripts/run-tests.js test-stage3-credentials-and-staff-auth.test.js` — **PASS (3.3s)**
2. `node scripts/run-tests.js` — **PASS (36/36 suites passed)** on isolated `localhost:5432/crm_test`.

---

## 4. Safety Confirmation
No deployment occurred, no production database was modified, Stages 1–2 and unrelated uncommitted user changes were preserved, and no secrets, credentials, tokens, or personal data were exposed.
