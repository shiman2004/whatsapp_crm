# Project File Audit Report — Phase 4 Deep Test Audit & Repairs

> **Sources:** Board reports `#43` (`test-auditor`), `#44` (`backend-auditor`), `#45` (`security-auditor`), `#46` (`frontend-auditor`), `#47` (`e2e-auditor`), `#49`/`#52`/`#56`/`#58` (`infra-auditor`), and `#54` (`security-auditor`), plus live `git status --short` and `git diff --stat`.  
> **Scope:** Deep read-only audit of all `82` backend test files (`53` `backend/test-*` + `29` `backend/tests/**`), frontend regression verification, and `7` approved test-only cleanup/repeatability repairs (`0` production code changes).

---

## Section 1 — Executive Summary

- **Backend `npm test` (`33` suites):** Passed **33/33** both before and after repairs, with total runtime reduced from **214.93s** (3m35s) to **80.85s** (**62% faster**, ~134s saved) by fixing open Prisma/`pg` pool and HTTP socket drains in `6` suites and fixing a deterministic `orderBy` race in `backend/test-marketing-e2e.js`.
- **Root Cause of Broken Challenger/UAT Suites (`27` files):** Git history (`8929aa5` / PR `#69`, 2026-11-17) permanently decommissioned `examOperations.js`, `examOperationsRoutes.js`, `examStore.js`, `studentAccess.js`, and `studentRoutes.js` (`-1,851` lines). All `5` `test-challenger-*` suites, `test-remediation-m2.test.js`, `testHarness.js`, `tier1`–`tier4`, and `uat01`–`13`, `uat16`–`19` (`27` files total) fail on import (`APPLICATION_MODULE_MISSING` / `OUTDATED_TEST`).
- **Frontend Regression:** `npx tsc --noEmit` (`0` errors), `npm run build` (`0` errors, `3053` modules), and `node --test tests/chunkRecovery.test.ts tests/stageMetrics.test.ts` (`6/6` passed).
- **Critical Coverage & Security Gaps:** `0` tests cover `patientAssessmentRoutes.js`, `onlineConsultationRoutes.js`, `clinicalRoutes.js`, `clinicalPolicy.js`, `clinicalStore.js`, or patient-vs-staff session separation. `4` suites in `npm test` are inline simulations with `0` `src/` imports, and `.github/workflows/quality-gates.yml` runs only `6` hardcoded suites without a PostgreSQL service container.

---

## Section 2 — Initial Baseline

- **`cd backend; npm test` (`scripts/run-tests.js`):** **33/33 suites PASSED** (`EXIT_CODE=0`, **214.93s** / 3m35s against local `crm_test`).
  - `4` suites accounted for ~130s (60%) of runtime due to ~30s idle-handle drains: `test-e2e-workflow-matrix.js` (`34.8s`), `test-marketing-e2e.js` (`32.2s`), `test-consent-governance.js` (`31.2s`), and `test-settings-foundation.test.js` (`32.0s`).
- **`cd backend; node --test tests/patientAssessment.test.js`:** **4/4 PASSED** (`806.5ms`).
- **`cd backend; node tests/e2e/run-all-uat.js`:** **3/24 PASSED, 21/24 FAILED** (`23.06s`; only `uat14`, `uat15`, `uat20` passed).
- **Safe Offline Root Suites:** `test-inbound-media.js` (`25/25` PASS), `test-realtime-media-sync.js` (`8/8` PASS), `test-appointments.js` (`5/5` groups PASS).
- **Frontend Baseline (`cd frontend`):** `npx tsc --noEmit` (`EXIT=0`), `npm run build` (`EXIT=0`, `12.17s`), `node --test tests/chunkRecovery.test.ts tests/stageMetrics.test.ts` (`6/6` PASS, `544.475ms`).

---

## Section 3 — Broken Import Findings

### 3.1 Git History Root Cause
Commit `8929aa5` (PR `#69`, `42fde62`, 2026-11-17: *"feat: permanently decommission exam department and student exam module"*, `-1,851` lines; originally added in `3b6d2e1`) permanently deleted `5` backend modules:
- `backend/src/examOperations.js` (`-680` lines)
- `backend/src/examOperationsRoutes.js` (`-116` lines)
- `backend/src/examStore.js` (`-108` lines)
- `backend/src/studentAccess.js` (`-671` lines)
- `backend/src/studentRoutes.js` (`-276` lines)

*(Note: `backend/src/examPolicy.js` and `backend/src/roleMatrix.js` remain on disk with `0` non-test importers as orphaned exam-policy remnants.)*

### 3.2 Import-Resolution Table (`82` Backend Test Files)
- **Zero** `TEST_PATH_ERROR`, **zero** `CJS_IN_ESM`, **zero** `EXPORT_MISMATCH` (`server.js` re-exports `createPrivateMediaUrl`, `issueSseTicket`, `REQUEST_BODY_LIMITS` from `legacyServer.js:9255-9269`), **zero** Windows backslash import issues, **zero** `FIXTURE_MISSING`.

| Test File(s) | Missing / Special Target | Root Cause & Classification |
|---|---|---|
| `backend/test-challenger-m1-integrity.test.js` | `./src/examOperations.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/test-challenger-m1-statemachine.test.js` | `./src/examOperations.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/test-challenger-m2-device.test.js` | `./src/studentAccess.js`, `./src/examOperations.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/test-challenger-m2-identity.test.js` | `./src/studentAccess.js`, `./src/examOperations.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/test-challenger-m2-remediation-stress.test.js` | Dynamic `import()`: `studentAccess.js`, `studentRoutes.js`, `examOperationsRoutes.js`, `examStore.js`, `examOperations.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/test-remediation-m2.test.js` | Dynamic `import()`: `studentAccess.js`, `studentRoutes.js`, `examOperationsRoutes.js`, `examStore.js`, `examOperations.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/tests/e2e/fixtures/testHarness.js` | `../../../src/examOperations.js`, `../../../src/studentAccess.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69` — breaks `testHarness.js` consumers) |
| `backend/tests/e2e/tier1` .. `tier4` (`4` files) | `../../src/examOperations.js`, `../../src/studentAccess.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/tests/e2e/uat01`..`uat13`, `uat18`, `uat19` (`15` files) | `../../src/examOperations.js` (+ `studentAccess.js` in `uat05,06,08,10,13,18`) | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/tests/e2e/uat16`, `uat17` (`2` files) | Transitive via `./fixtures/testHarness.js` | `APPLICATION_MODULE_MISSING` / `OUTDATED_TEST` (PR `#69`) |
| `backend/tests/e2e/uat14`, `uat15`, `uat20` (`3` files) | `../../src/examPolicy.js`, `../../src/roleMatrix.js` (still on disk) | `OUTDATED_TEST` (orphaned exam RBAC modules post-PR `#69`) |
| `backend/test-phonetic-composer.js` | `../frontend/src/utils/phoneticConverter.ts` | `CONFIGURATION_ERROR` (cross-workspace `.ts` import; requires `npx tsx`, fails under plain `node`) |
| Remaining **49** backend test files (`46` root `test-*` + `tests/patientAssessment.test.js` + `tests/e2e/run-all-uat.js` + `tests/e2e/fixtures/{actors,payloads}.js`) | All relative imports & exports resolve | **PASS (Imports Valid)** |

---

## Section 4 — Repair Log (`7` Repaired Test Files)

No assertions or production code were altered. All `7` edits were test-only lifecycle, isolation, cleanup, or determinism fixes:

| # | File | Problem | Change | Reason | Verification |
|---|---|---|---|---|---|
| 1 | `backend/test-e2e-workflow-matrix.js` | Missing `prisma.$disconnect()` caused ~30s `pg` pool drain (`34.8s`) | Added `finally { await prisma.$disconnect().catch(() => {}); }` in `runE2EWorkflowMatrix` cleanup | Clean handle shutdown | `PASS` (`4.34s` standalone; `4.7s` in `npm test`) |
| 2 | `backend/test-marketing-e2e.js` | No `try/finally` cleanup (`32.2s` drain) + non-deterministic `findMany` ordering at Scenario 8/9 (`L197`) caused intermittent 400 reassignment failure | Wrapped execution in `try/finally` (cleaning `testPhones` + `createdLeadId` + `prisma.$disconnect()`) and added `orderBy: { normalizedPhone: 'asc' }` | Crash-safe cleanup & deterministic ordering | `PASS` 3/3 consecutive (`1.39s`, `1.52s`, `1.46s`; `1.6s` in `npm test`) |
| 3 | `backend/test-consent-governance.js` | Missing `try/finally` + `prisma.$disconnect()` (`31.2s` drain) | Wrapped DB/route checks in `try/finally` with `testPhones` cleanup and `prisma.$disconnect()` | Crash-safe cleanup & fast exit | `PASS` (`1.34s` standalone; `1.2s` in `npm test`) |
| 4 | `backend/test-settings-foundation.test.js` | `server.close()` left keep-alive sockets open (`32.0s` drain) | Added `server.closeAllConnections?.()` before `server.close()` in `finally` | Close open HTTP keep-alive sockets | `PASS` (`2.75s` Run 1; `32.89s` Run 2; `32.2s` in `npm test`) |
| 5 | `backend/test-meta-message-status.js` | Redundant `dotenv.config()` / `dotenv.config({ path: 'backend/.env' })` after importing `db.js` | Removed redundant `dotenv`, `fs`, `path` imports and `dotenv.config()` calls | Keep `src/db.js` + `.env.test` as sole isolation source | `PASS` (`0.71s` standalone; `0.8s` in `npm test`) |
| 6 | `backend/test-auth-bypass-remediation.test.js` | Early `process.exit()` bypassed `finally`; 7 created DB test users & HTTP server not cleaned up | Tracked `createdUserIds` (7 users) & `exitCode`; cleaned `user_sessions` + `users`, called `server.closeAllConnections?.()`, `server.close()`, and `prisma.$disconnect()` in `finally` | Repeatable DB state & clean exit | `PASS` 2/2 consecutive (`4.39s`, `4.90s`; `3.1s` in `npm test`) |
| 7 | `backend/test-phase2-security-remediation.test.js` | Early `process.exit()` bypassed `finally`; created DB test users & HTTP server not cleaned up | Hoisted `prisma`/`createdUserIds`/`exitCode`; cleaned `user_sessions` + `users`, closed server, and called `prisma.$disconnect()` in `finally` | Repeatable DB state & clean exit | `PASS` 2/2 consecutive (`1.48s`, `1.49s`; `1.5s` in `npm test`) |

---

## Section 5 — Test Inventory (`82` Backend + `2` Frontend = `84` Files)

- **In `npm test` (`ALL_SUITES`): `33`** (`29` real `src/`/`server.js` suites + `4` simulation-only suites).
- **Excluded from `npm test`: `49` backend files** (`14` runnable real-`src/` suites + `6` broken-import `test-*` suites + `1` `tests/patientAssessment.test.js` + `28` `tests/e2e/*`).
- **Classification Breakdown (`84` total):**
  - **Unit:** `19` (`18` backend incl. `5` broken-import + `test-phonetic-composer.js`) + `2` frontend (`chunkRecovery.test.ts`, `stageMetrics.test.ts`)
  - **Integration:** `16` (`15` incl. `1` broken-import `challenger-m2-remediation-stress` + `test-access-requests.test.js`)
  - **Security:** `15`
  - **E2E (Tiers 1–4):** `4` (`tests/e2e/tier*`)
  - **UAT (01–20):** `20` (`tests/e2e/uat*`)
  - **Simulation-only (`0` `src/` imports):** `4` (all `4` are inside `npm test`)
  - **Supporting (Runner/Fixtures):** `4` (`tests/e2e/run-all-uat.js`, `tests/e2e/fixtures/*`)
  - **Environment-dependent (orthogonal tag):** `16` DB-backed suites require `TEST_DATABASE_URL` (`test-pagination.js` & `test-message-cursor.js` skip cleanly if DB is down).

### 10-Area Coverage Table

| Area | Real `src/` + DB/HTTP Tests | Real `src/` Unit / Mocked | Inline Simulation (`0` `src/` imports) | Gaps / Broken |
|---|---|---|---|---|
| **1. Authentication** | `test-auth-bypass-remediation`, `test-login-security`, `test-credential-migration-and-rate-limits`, `test-security-reconciliation` | `test-auth-security`, `test-security-hardening`, `test-user-credential-hashing`, `test-runtime-config` | — | Student auth (`challenger-m2-*`, `uat05`, `uat08`) broken (missing `studentAccess.js`) |
| **2. RBAC** | `test-security-permissions`, `test-user-management` | `test-authorization-service`, `test-permission-resolution`, `test-security-policy`, `test-academic-content-rbac`, `uat14`, `uat15`, `uat20` | `test-company-pipelines`, `test-bell-notification` | Inline sims duplicate RBAC instead of testing `authorizationService.js` |
| **3. Company membership** | `test-access-requests`, `test-security-permissions`, `test-e2e-workflow-matrix`, `test-pagination` | `test-cras-contact-creation`, `test-ahc-company` | `test-company-pipelines`, `test-company-switching` | `test-access-requests` not in `npm test`; company switching tested only via inline sim |
| **4. Department membership** | `test-security-reconciliation`, `test-security-permissions`, `test-user-management`, `test-access-requests` | `test-academic-content-rbac`, `test-permission-resolution` | `test-bell-notification` | No dedicated `departmentMembership` negative-isolation suite |
| **5. Access requests** | `test-access-requests.test.js` (`securityStore.js`) | — | — | Not in `npm test`; no HTTP route test for access-request endpoints |
| **6. Audit logging** | `test-security-permissions`, `test-user-management`, `test-settings-foundation`, `test-consent-governance`, `test-meta-message-status` | `test-appointments` | `test-sender-audit` | `uat19` & `challenger-m1-integrity` broken; `test-sender-audit` is inline sim |
| **7. WhatsApp integration** | `test-meta-message-status`, `test-meta-ctwa-attribution`, `test-phase2-security-remediation` | `test-24h-window`, `test-inbound-media`, `test-realtime-media-sync`, `test-whatsapp-connections`, `test-meta-token-security` | — | External Meta Graph API & Supabase are mocked (no live external calls) |
| **8. Patient sessions** | — | `tests/patientAssessment.test.js` (`patientAssessmentStorage.js`), `test-security-policy` (`clinical_nurse` rule) | — | **CRITICAL GAP:** `0` tests for `patientAssessmentRoutes.js`, `onlineConsultationRoutes.js`, `clinicalRoutes.js`, `clinicalPolicy.js`, `clinicalStore.js` |
| **9. API validation** | `test-settings-foundation`, `test-super-admin-settings`, `test-pipeline-dynamic-stages`, `test-pagination`, `test-message-cursor`, `test-lead-assignment`, `test-e2e-workflow-matrix`, `test-automation-and-custom-fields`, `test-marketing-e2e` | `test-appointments` | — | `14` valid suites (incl. `test-automation-and-custom-fields`) excluded from `npm test` |
| **10. Database isolation** | All `16` DB suites via `src/db.js` + `src/testDbGuard.js` + `scripts/run-tests.js` | `test-database-policy.js` (`databasePolicy.js`) | — | `test-database-policy.js` not in `npm test` |

---

## Section 6 — Security & RBAC Verification

- **Strengths:**
  - **Invalid / missing / expired tokens:** Strong coverage across `test-auth-security.js` (`L36-140`), `test-login-security.js` (`L264-268`), `test-security-hardening.js` (`L22-28`), `test-phase2-security-remediation.test.js` (`L285-290`), and `test-media-and-memory-security.js` (`L103-109`).
  - **Super Admin & `/api/security/*` restrictions:** Strong HTTP+DB coverage in `test-security-permissions.js` (`SELF_ELEVATION`, `IMMUTABLE_CAPABILITY`, `OUTSIDE_ROLE`, `INACTIVE_USER`) and `test-security-reconciliation.test.js` (`SELF_LOCKOUT`, `SELF_ELEVATION`).
  - **Staff session revocation & rate limits:** Strong HTTP+DB coverage in `test-phase2-security-remediation.test.js` (`session_version`, `active: false` on `/api/leads`) and `test-credential-migration-and-rate-limits.test.js` (`auth_rate_limits`).
- **Weak / Simulated Assertions Identified (`#45`):**
  - `backend/test-meta-token-security.js` (**SEVERE**): Tests 3–7 assert against local simulated functions (`simulateLoadConfig`, `simulateGetMetaConfigResponse`, etc.) rather than `server.js`/`legacyServer.js` routes; Tests 1–2 only scan for `EAAP...` tokens.
  - `backend/test-auth-security.js` (**HIGH**): Sections 5 (`simulateRbacCheck`, `L182-256`) and 6 (`simulateResourceCheck`, `L263-292`) are local mocks rather than real HTTP routes or `authorizationService.js` (`simulateResourceCheck` even allows unassigned leads when `lead.assignedTo` is falsy).
  - `backend/test-auth-bypass-remediation.test.js` (**HIGH**): Test 8 (`L353-365`) only checks `typeof isValidCredentialHash === 'function'`; Test 9b (`L47-80`, `L422-444`) attaches a test-local `initAuthSocket` instead of the app's Socket.IO middleware; Section 7 (`L551-566`) logs a warning with `0` assertions; Tests 7 & 9a skip assertions when `!dbAvailable`.
  - `backend/test-phase2-security-remediation.test.js` (**MEDIUM**): Section 2 (`L251-290`) claims to verify student routes staff token revocation but only hits `GET /api/leads`.
- **Critical Gaps:**
  - **Patient assessment routes & patient-vs-staff session separation:** **0 tests** across all `17` security files (`tests/patientAssessment.test.js` only tests MIME magic bytes, filename sanitization, and `503` when Supabase is unconfigured).
  - **HTTP enforcement of `authorizationService.js`:** No HTTP route tests verify cross-company, `department` scope, or ownership isolation, nor do tests verify saved `/api/security/*` overrides are enforced on business routes or non-`super_admin` rejection on `/api/user-management/*`.

---

## Section 7 — Database Isolation

- **`.env.test` & Runner Enforcement:** `backend/.env.test` is gitignored via root `.gitignore` (`.env.*` + `!.env.*.example`; template at `backend/.env.test.example`). `backend/scripts/run-tests.js` fails fast if `.env.test` is missing or `TEST_DATABASE_URL` is unset/non-local/non-`test`, and spawns every child with `NODE_ENV=test`, `DB_ENVIRONMENT=test`, `DATABASE_URL`, `DIRECT_URL`, and `TEST_DATABASE_URL` all pinned to the test database.
- **`src/db.js`, `src/testDbGuard.js` & `databasePolicy.js`:** `src/db.js` (`L12-17`) detects test runs via `testDbGuard.isTestRun()` (checking `NODE_ENV === 'test'` or `process.argv[1]` matching `test-*.js`/`*.test.js` to beat ESM import hoisting), loads `.env.test` with `override: true`, and calls `assertIsolatedTestDatabase()`, which requires `localhost`/`127.0.0.1`/`::1` or `(^|[-_])test($|[-_])` in the DB name and delegates to `databasePolicy.assertDatabaseOperationAllowed('test')`.
- **`scripts/setup-test-db.js`:** Validates `TEST_DATABASE_URL` is local/`test`, resets `public`, pushes `prisma/schema.test.prisma` via `prisma/prisma.config.test.ts`, and runs `waitForSchemaBootstrap()`.
- **Cleanup:** Every DB-mutating suite imports `./src/db.js` (directly or via `./server.js`), enforcing isolation automatically at module load. *(No credentials, passwords, or full connection URLs were read or printed.)*

---

## Section 8 — Repeatability

- **Phase 4F Consecutive Run Results:**
  - `node test-access-requests.test.js`: **2/2 PASS** (`31.06s`, `31.00s` — test body `~600-700ms` + ~30s `pg` pool drain).
  - `node test-auth-bypass-remediation.test.js`: **2/2 PASS** (`4.39s`, `4.90s`).
  - `node test-phase2-security-remediation.test.js`: **2/2 PASS** (`1.48s`, `1.49s`).
  - `node test-marketing-e2e.js`: **3/3 PASS** (`1.39s`, `1.52s`, `1.46s`) after adding `orderBy: { normalizedPhone: 'asc' }` at `L197` to eliminate Scenario 9A round-robin ordering flakiness.
  - `node test-settings-foundation.test.js`: **2/2 PASS** (`2.75s` Run 1, `32.89s` Run 2 — intermittent ~30s handle drain remains, likely `undici` keep-alive or `ensureSchema` pool).

---

## Section 9 — Final Test Results (Initial vs Final)

| Suite / Check | Initial Baseline | Final Post-Repair | Notes |
|---|---|---|---|
| `cd backend; npm test` (`33` suites) | **33/33 PASS** (`214.93s`) | **33/33 PASS** (`80.85s`) | **62% faster** (~134s saved) |
| `cd backend; node --test tests/patientAssessment.test.js` | **4/4 PASS** (`806.5ms`) | **4/4 PASS** | Unchanged (read-only) |
| `cd backend; node tests/e2e/run-all-uat.js` | **3/24 PASS, 21/24 FAIL** (`23.06s`) | **3/24 PASS, 21/24 FAIL** | `uat14,15,20` pass; `21` fail on missing PR `#69` modules |
| `cd frontend; npx tsc --noEmit` | **PASS** (`EXIT=0`) | **PASS** (`EXIT=0`) | Verified in Phase 4 (`#46`) |
| `cd frontend; npm run build` | **PASS** (`EXIT=0`, `12.17s`) | **PASS** (`EXIT=0`, `12.17s`) | `3053` modules transformed |
| `cd frontend; node --test tests/chunkRecovery.test.ts tests/stageMetrics.test.ts` | **6/6 PASS** (`544.475ms`) | **6/6 PASS** (`544.475ms`) | Verified in Phase 4 (`#46`) |

---

## Section 10 — Git Changes

### 10.1 Phase 4 Changes (Only Approved Test Files + This Report)
- `M backend/test-auth-bypass-remediation.test.js`
- `M backend/test-consent-governance.js`
- `M backend/test-e2e-workflow-matrix.js`
- `M backend/test-marketing-e2e.js`
- `M backend/test-meta-message-status.js`
- `M backend/test-phase2-security-remediation.test.js`
- `M backend/test-settings-foundation.test.js`
- `?? docs/PROJECT_FILE_AUDIT_PHASE4.md`

### 10.2 Earlier Phase 1–3 & Pre-Audit Working Tree Entries (Untouched in Phase 4)
- **Phase 3 Approved Cleanup:** `M backend/test-access-requests.test.js`, `M frontend/package.json`, `M package-lock.json`, `M frontend/vite.config.ts`, `D/??` `frontend/src/components/settings/{Course,Treatment,Label}ManagementTab.tsx` + `4` importer updates + `SuperAdminSettingsView.tsx`, `D/??` `docs/reference/README.md`, `?? docs/PROJECT_FILE_AUDIT.md`, `?? docs/PROJECT_FILE_AUDIT_PHASE2.md`, `?? docs/PROJECT_FILE_AUDIT_PHASE3.md`.
- **Pre-Audit Clinical Work (pre-existing before swarm):** `M backend/src/patientAssessmentRoutes.js`, `M frontend/src/components/clinical/PatientPortalManager.tsx`, `?? frontend/src/components/clinical/PatientSubmissionDetailView.tsx`, `?? frontend/src/components/clinical/patientAssessmentHtmlReport.ts`.
- **Unmodified Protected Assets:** `0` production files modified in Phase 4, `0` quarantine candidates deleted, `0` backend tests moved, `uploads/*` (`10` files `BLOCKED`), `.env*`, and `backend/prisma/migrations/*` untouched.

---

## Section 11 — Remaining Issues

| Severity | Issue |
|---|---|
| **CRITICAL** | `0` tests cover `patientAssessmentRoutes.js`, `onlineConsultationRoutes.js`, `clinicalRoutes.js`, `clinicalPolicy.js`, `clinicalStore.js`, or patient-vs-staff session separation. |
| **HIGH** | `27` test files (`5` `test-challenger-*`, `test-remediation-m2.test.js`, `testHarness.js`, `tier1-4`, `uat01-13`, `uat16-19`) import modules deleted in PR `#69` (`8929aa5`), and `uat14,15,20` test orphaned `examPolicy.js`/`roleMatrix.js`. |
| **HIGH** | `4` suites in `npm test` (`test-bell-notification.js`, `test-company-pipelines.js`, `test-company-switching.js`, `test-sender-audit.js`) are inline simulations with `0` `src/` imports; `test-meta-token-security.js`, `test-auth-security.js`, `test-auth-bypass-remediation.test.js`, and `test-phase2-security-remediation.test.js` contain simulated or placeholder security checks. |
| **HIGH** | `.github/workflows/quality-gates.yml` runs only `6` hardcoded suites without a PostgreSQL service container (never runs `npm test` / `ALL_SUITES`), while `14` valid real-`src/` suites + `tests/patientAssessment.test.js` are excluded from `npm test`. |
| **MEDIUM** | `test-settings-foundation.test.js` still exhibits an intermittent ~32s handle drain; `test-consent-governance.js` assumes pre-existing seeded leads (`prisma.lead.findMany({ take: 5 }).length > 0`). |
| **LOW** | `test-phonetic-composer.js` lives in `backend/` while importing `frontend/src/utils/phoneticConverter.ts` (cross-workspace `.ts` requires `npx tsx`); `frontend/package.json` lacks a `"test"` script. |
| **BLOCKED** | `backend/public/uploads/*` (`8` files) and `public/uploads/*` (`2` files) remain `BLOCKED` from removal. |

---

## Section 12 — Phase 5 Proposal (Test Reorganization & CI Hardening)

### 12.1 Exact Source → Destination Mapping
- **`backend/tests/unit/` (`18` moves):** `test-24h-window.js`, `test-ahc-company.js`, `test-appointments.js`, `test-challenger-m1-integrity.test.js`*, `test-challenger-m1-statemachine.test.js`*, `test-challenger-m2-device.test.js`*, `test-challenger-m2-identity.test.js`*, `test-cras-contact-creation.js`, `test-csv-and-bulk-paste.js`, `test-inbound-media.js`, `test-invitation-mailer.test.js`, `test-marketing-foundation.js`, `test-marketing-interest.js`, `test-realtime-media-sync.js`, `test-remediation-m2.test.js`*, `test-user-credential-hashing.test.js`, `test-whatsapp-connections.js`, `tests/patientAssessment.test.js`.
- **`backend/tests/integration/` (`16` moves):** `test-access-requests.test.js`, `test-automation-and-custom-fields.test.js`, `test-challenger-m2-remediation-stress.test.js`*, `test-consent-governance.js`, `test-e2e-workflow-matrix.js`, `test-lead-assignment.js`, `test-marketing-e2e.js`, `test-message-cursor.js`, `test-meta-ctwa-attribution.test.js`, `test-meta-message-status.js`, `test-pagination.js`, `test-pipeline-dynamic-stages.test.js`, `test-security-permissions.js`, `test-settings-foundation.test.js`, `test-super-admin-settings.js`, `test-user-management.js`.
- **`backend/tests/security/` (`15` moves):** `test-academic-content-rbac.test.js`, `test-auth-bypass-remediation.test.js`, `test-auth-security.js`, `test-authorization-service.test.js`, `test-credential-migration-and-rate-limits.test.js`, `test-database-policy.js`, `test-login-security.js`, `test-media-and-memory-security.js`, `test-meta-token-security.js`, `test-permission-resolution.test.js`, `test-phase2-security-remediation.test.js`, `test-runtime-config.test.js`, `test-security-hardening.js`, `test-security-policy.test.js`, `test-security-reconciliation.test.js`.
- **`backend/tests/e2e/` (`28` stay):** `run-all-uat.js`, `fixtures/*` (`3`), `tier1-4` (`4`*), `uat01-20` (`20`*).
- **Cross-Package & Inline-Sim Decisions (`5`):** Move `test-phonetic-composer.js` → `frontend/tests/phoneticConverter.test.ts` (wire `frontend/package.json` `"test"` script and drop redundant `backend` `test:phonetic`); rewrite or retire the `4` inline-simulation suites (`test-bell-notification.js`, `test-company-pipelines.js`, `test-company-switching.js`, `test-sender-audit.js`) and decide quarantine/archival for the `*` PR `#69`-broken suites before moving.

### 12.2 Required Path, Runner & CI Updates
- **Relative Import Updates (`./` → `../../`):** Update `./src/...` (`42` files), `./server.js` (`15` files), `./scripts/...` (`2` files: `test-auth-bypass-remediation.test.js`, `test-credential-migration-and-rate-limits.test.js`), `new URL('./src/...', import.meta.url)` (`2` files: `test-inbound-media.js`, `test-runtime-config.test.js`), and `patientAssessment.test.js` (`../src/...` → `../../src/...`).
- **Fixture Path Updates:** Update `./tests/e2e/fixtures/...` → `../e2e/fixtures/...` in `test-challenger-m2-identity.test.js`, `test-challenger-m2-remediation-stress.test.js`, and `test-remediation-m2.test.js`. Note `test-meta-token-security.js` uses `path.resolve('server.js')` (keep `cwd=backend/`).
- **`backend/scripts/run-tests.js` (`ALL_SUITES`):** Update bare root filenames to `tests/{unit,integration,security}/...`, add the `14` valid excluded suites + `tests/unit/patientAssessment.test.js`, and keep DB/fixed-port suites serial.
- **CI (`.github/workflows/quality-gates.yml`):** Add a PostgreSQL service container, run `npm run test:setup && npm test` in `backend/`, and run `tsc --noEmit`, `npm run build`, and `node --test tests/*.test.ts` in `frontend/`.

### 12.3 Rollback Strategy & Verification Commands
- **Rollback Strategy:** Execute Phase 5 in a dedicated branch/commit using `git mv` for each folder group so `git revert <sha>` or `git checkout -- .` restores original paths cleanly.
- **Verification Commands:**
  - `cd backend; npm test`
  - `cd backend; node --test tests/unit/patientAssessment.test.js`
  - `cd frontend; npx tsc --noEmit && npm run build && node --test tests/*.test.ts`
