# Project File Audit Report (Phase 7)

> **Audit Mode:** Read-Only Synthesis  
> **Sources:** Board reports `#5` (`frontend-auditor`), `#6` (`test-auditor`), and `#7` (`backend-auditor`)  
> **Scope Exclusions:** `node_modules/`, `dist/`, `build/`, `.git/`, generated Prisma client, and `logs/`  
> **Security Note:** No `.env` secret values, API keys, tokens, passwords, or patient data were read or included in this report.

---

## 1. Project Overview & Exact Counts

The repository is a full-stack WhatsApp CRM and Academic/Clinical operations platform consisting of a React/Vite/TypeScript frontend (`frontend/`), a Node.js/Express/Prisma/PostgreSQL backend (`backend/`), root workspace orchestration (`dev.js`, `package.json`, `prisma.config.ts`), CI/CD workflows (`.github/`), utility scripts (`scripts/`), and project documentation (`docs/`).

### 1.1 Exact File Counts by Audit Scope

| Audit Scope | Total Audited | KEEP-Essential | KEEP-Supporting | ORGANIZE | REVIEW | SAFE TO REMOVE |
|---|---:|---:|---:|---:|---:|---:|
| **Frontend** (`frontend/`, incl. `frontend/tests/`) | **236** | 169 | 26 | 3 | 11 | 27 |
| **Backend Tests** (`backend/test-*` + `backend/tests/`) | **82** | 0 | 4 | 72 | 6 | 0 |
| **Backend Non-Test, Root, CI/CD & Docs** | **216** | 92 | 81 | 3 | 22 | 18 |
| **Deduplicated Repository Total** | **534** | **261** | **111** | **78** | **39** | **45** |

*Notes on count reconciliation:*
- `frontend/tests/` (`2` files: `chunkRecovery.test.ts`, `stageMetrics.test.ts`) is included in both the Frontend audit (`236`) and the Phase 3 Test audit (`84` total test files = `82` backend + `2` frontend). The deduplicated repository total (`534`) counts those `2` files once under Frontend `KEEP-Supporting`.
- In the backend test audit (`82` backend test files), `24` files (`backend/tests/e2e/tier*` and `backend/tests/e2e/uat*`) are already located under `backend/tests/e2e/` and are grouped under `ORGANIZE` alongside the `48` test files to be moved into `backend/tests/{unit,integration,security}/`.

### 1.2 Dependency & Script Overview

- **Frontend (`frontend/package.json`):**
  - Unused `dependencies` (`4`): `lamejs` (0 refs), `qrcode` (0 refs), `react-is` (0 refs), `react-flatpickr` (0 `src/` imports; `FlatpickrBase.tsx` uses `flatpickr` directly, though `vite.config.ts` `manualChunks` still lists `react-flatpickr`).
  - Unused `devDependencies` (`2`): `@types/qrcode` (0 refs), `@types/react-flatpickr` (0 refs).
  - Missing script: `frontend/package.json` has **no** `test` script despite having `2` `node:test` files in `frontend/tests/`.
- **Backend (`backend/package.json`):**
  - `0` unused dependencies: all `8` `dependencies` and `prisma` `devDependency` are imported/used.
  - `npm test` (`node scripts/run-tests.js`) runs `33` explicit `ALL_SUITES`, leaving `20` root `backend/test-*` files, `backend/tests/patientAssessment.test.js`, and `backend/tests/e2e/run-all-uat.js` outside `npm test`.
  - `npm run test:phonetic` (`npx tsx test-phonetic-composer.js`) is redundant with `npm test` (which already includes `test-phonetic-composer.js`).
- **Repository Root (`package.json`):**
  - Lists `@ffmpeg-installer/ffmpeg`, `@prisma/client`, `@supabase/supabase-js`, and `@prisma/adapter-pg` in root `dependencies`, even though root files (`prisma.config.ts`, `dev.js`) only use `prisma` and `dotenv`.

---

## 2. Essential Files (`KEEP-Essential` — 261 files)

These files are required for production builds, runtime execution, database migrations, or CI quality gates.

### 2.1 Backend, Root & CI/CD (`92` files)
- **`backend/src/` (`46` files):** Core application runtime reachable from `backend/server.js` → `backend/src/app.js` → `backend/src/legacyServer.js`, including Express routes, PostgreSQL/Prisma data layer, authentication/security helpers, marketing services, mailers, and settings.
- **`backend/` root (`7` files):** `backend/server.js`, `backend/package.json`, `backend/package-lock.json`, `backend/prisma.config.ts`, `backend/.env`, `backend/.env.example`, `backend/.env.test`.
- **`backend/prisma/` (`31` files):** `backend/prisma/schema.prisma`, `backend/prisma/seed.js`, and `29` SQL migration files under `backend/prisma/migrations/*.sql`.
- **`backend/data/` (`1` file):** `backend/data/cras-course-inquiries.json` (actively loaded by `backend/src/studentDatabaseRoutes.js`).
- **Repository root (`6` files):** `package.json`, `package-lock.json`, `dev.js`, `.gitignore`, `.env`, `prisma.config.ts`.
- **CI/CD (`.github/` — `1` file):** `.github/workflows/quality-gates.yml`.

### 2.2 Frontend (`169` files)
- **Entrypoints & Core (`frontend/src/`):** Reachable from `frontend/src/main.tsx` and `frontend/src/App.tsx` via static imports, lazy imports, CSS imports, and active `public/` asset references (e.g., `public/logo.png`, `public/cras-logo.png`, active CRM chat, appointments, lead management, `EnterpriseSettingsHub`, `UserManagementView`, `PublicPatientAssessmentPortal`, `LeadInfoPanel`, `BookUpdateAppointmentModal`, `AppointmentBookingsView`).

---

## 3. Supporting Files (`KEEP-Supporting` — 111 files) & Phase 3 Special Test File Audit

### 3.1 Non-Test Supporting Files (`105` files)
- **Frontend (`24` non-test files):**
  - Root configs, lockfile & docs (`7`): `frontend/package.json`, `frontend/package-lock.json`, `frontend/tsconfig*.json`, `frontend/vite.config.ts`, `frontend/index.html`, `frontend/README.md`, etc.
  - Loading skeletons/UI (`13`): `frontend/src/components/ui/loading/*`.
  - Simulators, Blueprints & Mock Data (`4`): `WhatsAppSimulator.tsx`, `ArchitectureBlueprint.tsx`, `WebhookSimulatorPlayground.tsx`, `frontend/src/mockData/initialData.ts`.
- **Backend & Repo Supporting (`81` files):**
  - `backend/` root (`4`): `backend/webhook-standalone.js` (`npm run webhook` compatibility shim), `backend/nodemon.json` (supporting config, though `dev` uses `node --watch server.js`), `backend/.env.test.example`, `backend/README.md`.
  - `backend/prisma/` (`2`): `backend/prisma/schema.test.prisma`, `backend/prisma/prisma.config.test.ts` (used by `backend/scripts/setup-test-db.js`).
  - `backend/scripts/` (`8`): `run-tests.js`, `setup-test-db.js`, `run-prisma-operation.js`, `migrate-media-private.js`, `bench-leads.mjs`, `seed-bench-data.mjs` (referenced in `backend/package.json`), plus `migrate-legacy-credentials.js` and `remediate-privileged-credentials.js` (imported by security tests).
  - Repository root (`1`): `README.md`.
  - CI/CD docs (`.github/` — `1`): `.github/CI.md`.
  - Documentation (`65`): `docs/` (`59` files) and `backend/docs/` (`6` files).

### 3.2 Phase 3 Special Test File Audit Summary

- **Total test-related files audited:** **84**
  - `backend/test-*` root files: **53** (`33` included in `npm test`, `20` excluded from `npm test`)
  - `backend/tests/` files: **29** (`1` `patientAssessment.test.js`, `1` `e2e/run-all-uat.js`, `3` `e2e/fixtures/*`, `4` `e2e/tier*`, `20` `e2e/uat*`)
  - `frontend/tests/` files: **2** (`chunkRecovery.test.ts`, `stageMetrics.test.ts`)
- **Supporting Test Infrastructure (not test cases):** `backend/scripts/run-tests.js`, `backend/scripts/setup-test-db.js`, `backend/src/testDbGuard.js`, `backend/prisma/schema.test.prisma`, `backend/prisma/prisma.config.test.ts`, `backend/.env.test.example` → all **KEEP-Supporting**.
- **Test File Classification Breakdown (`84` files):**
  - `KEEP-Supporting`: **6** (`backend/tests/e2e/fixtures/{actors,payloads,testHarness}.js`, `backend/tests/e2e/run-all-uat.js`, `frontend/tests/chunkRecovery.test.ts`, `frontend/tests/stageMetrics.test.ts`)
  - `ORGANIZE`: **72** (`47` root `backend/test-*` files + `1` `backend/tests/patientAssessment.test.js` to move into `backend/tests/{unit,integration,security}/`, plus `24` `backend/tests/e2e/{tier*,uat*}` already under `tests/e2e/`)
  - `REVIEW`: **6** (`test-bell-notification.js`, `test-company-pipelines.js`, `test-company-switching.js`, `test-sender-audit.js`, `test-access-requests.test.js`, `test-phonetic-composer.js`)
  - `SAFE TO REMOVE`: **0**

#### `backend/package.json` Test Scripts
| Script | Command | Status | Notes |
|---|---|---|---|
| `test` | `node scripts/run-tests.js` | **KEEP** | Runs `33` explicit `ALL_SUITES` sequentially against `TEST_DATABASE_URL` (requires `backend/.env.test`). Misses `20` root `test-*` files, `tests/patientAssessment.test.js`, and `tests/e2e/run-all-uat.js`. |
| `test:setup` | `node scripts/setup-test-db.js` | **KEEP** | Drops/recreates `public` on `TEST_DATABASE_URL`, pushes `schema.test.prisma`, runs `ensureSchema`. |
| `test:phonetic` | `npx tsx test-phonetic-composer.js` | **REVIEW / REDUNDANT** | `test-phonetic-composer.js` is already in `ALL_SUITES` (`npm test`) and tests `frontend/src/utils/phoneticConverter.ts`. |

#### Complete Per-File Test Audit Table (`84` Files)

| File | (1) Feature Tested | (2) `npm test` | (3) Unique Logic | (4) Overlap | (5) Real DB / Ext | (6) Mutates Real Data | (7) Safe Repeat | (8) Classification |
|---|---|---|---|---|---|---|---|---|
| `backend/test-24h-window.js` | WhatsApp 24h window status/countdown | Yes | Yes (`whatsappWindow.js`) | None | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-academic-content-rbac.test.js` | Academic content draft/publish RBAC | No | Yes (`roleMatrix.js`) | Partial (`uat15`) | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-access-requests.test.js` | Access requests & multi-company memberships | No | Yes (`securityStore.js`) | None | Yes (Test DB) | Yes (mutates user memberships, partial cleanup) | No | `REVIEW` (needs membership restore + move to `integration/`) |
| `backend/test-ahc-company.js` | AHC brand config, phone ID & serials | No | Partial (`companyConfig.js`) | `test-cras-contact-creation.js` | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` (consider merge w/ CRAS) |
| `backend/test-appointments.js` | Appointment slot conflicts & routes | Yes | Yes (`conflictEngine.js`, `appointmentRoutes.js`) | None | No (in-memory mock) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-auth-bypass-remediation.test.js` | P0 auth bypass, Socket.IO auth, login rate limit | Yes | Yes (HTTP + Socket.IO + DB) | Partial (`test-login-security.js`) | Yes (Test DB) | Yes (creates/cleans test user) | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-auth-security.js` | JWT signing/verify & public route exemptions | Yes | Yes (`server.js` auth helpers) | Partial (`test-security-hardening.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-authorization-service.test.js` | `authorizationService.js` RBAC & scoping | No | Yes (`authorizationService.js`) | Partial (`test-security-policy.test.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-automation-and-custom-fields.test.js` | Automation dry-run & custom fields API | No | Yes (`automationEngine.js` + HTTP) | None | Yes (Test DB) | Yes (creates/cleans test entities) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-bell-notification.js` | Bell notification unread counts & scoping | Yes | **No** (inline mock only, 0 `src/` imports) | None | No | No | Yes | `REVIEW` (inline simulation, no prod import) |
| `backend/test-challenger-m1-integrity.test.js` | Exam ops discussion history & attachment integrity | No | Yes (`examOperations.js` adversarial) | Partial (`uat03`, `uat19`) | No (in-memory double) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-challenger-m1-statemachine.test.js` | Exam workflow state machine & role transitions | No | Yes (`examOperations.js` adversarial) | Partial (`uat01`-`uat04`, `uat12`) | No (in-memory double) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-challenger-m2-device.test.js` | Student 2-device limit & session concurrency | No | Yes (`studentAccess.js` adversarial) | Partial (`uat07`-`uat09`) | No (in-memory double) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-challenger-m2-identity.test.js` | Student password policy & identity linking | No | Yes (`studentAccess.js`, `examPolicy.js`) | Partial (`uat05`, `uat06`) | No (in-memory `TestStore`) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-challenger-m2-remediation-stress.test.js` | M2 HTTP + service stress (3rd device, sessions) | No | Yes (`legacyServer.js` + `studentRoutes.js`) | `test-remediation-m2.test.js` | No (memory exam store) | No | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-company-pipelines.js` | Company pipeline RBAC & filtering | Yes | **No** (inline mock only, 0 `src/` imports) | None | No | No | Yes | `REVIEW` (inline simulation, no prod import) |
| `backend/test-company-switching.js` | Lead company switching & treatment reset | Yes | **No** (inline mock only, 0 `src/` imports) | None | No | No | Yes | `REVIEW` (inline simulation, no prod import) |
| `backend/test-consent-governance.js` | Marketing consent gates & opt-out enforcement | Yes | Yes (`marketing/routes.js` + DB) | Partial (`test-marketing-e2e.js`) | Yes (Test DB) | Yes (creates/cleans marketing rows) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-cras-contact-creation.js` | CRAS/RWC phone resolution & pipeline rules | Yes | Yes (`companyConfig.js`) | `test-ahc-company.js` | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-credential-migration-and-rate-limits.test.js` | Legacy `enc:v1:`→`scrypt` migration & DB rate limits | No | Yes (`db.js` + auth rate limits) | Partial (`test-security-reconciliation.test.js`) | Yes (Test DB) | Yes (creates/cleans test rows) | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-csv-and-bulk-paste.js` | RFC-4180 CSV & E.164 phone normalization | No | Yes (`marketing/normalization.js`) | Partial (`test-marketing-e2e.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-database-policy.js` | DB env safety guard (`databasePolicy.js`) | No | Yes (`databasePolicy.js`) | None | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-e2e-workflow-matrix.js` | 12-module CRM HTTP E2E workflow matrix | Yes | Yes (full `server.js` spawn + DB) | Broadly overlaps unit/module suites | Yes (Test DB) | Yes (creates/cleans test data) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-inbound-media.js` | Inbound WhatsApp media pipeline & signed URLs | Yes | Yes (`whatsappMedia.js`) | Partial (`test-realtime-media-sync.js`) | No (Prisma/storage doubles) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-invitation-mailer.test.js` | User invitation emailer service | No | Yes (`invitationMailer.js`) | None | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-lead-assignment.js` | Lead assignment locking & coordinator RBAC | Yes | Yes (`server.js` spawn + DB) | Partial (`test-e2e-workflow-matrix.js`) | Yes (Test DB) | Yes (creates/cleans test users/leads) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-login-security.js` | Login validation, anti-enumeration, rate limit | Yes | Yes (`server.js` HTTP) | Partial (`test-auth-bypass-remediation.test.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-marketing-e2e.js` | Public marketing contacts/campaigns E2E | Yes | Yes (`marketing/routes.js` + DB) | Partial (`test-consent-governance.js`) | Yes (Test DB) | Yes (creates/cleans marketing rows) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-marketing-foundation.js` | Marketing capability matrix & route auth | Yes | Yes (`marketing/permissions.js`) | Partial (`test-marketing-e2e.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-marketing-interest.js` | Marketing reply interest & consent detection | No | Yes (`marketingInterest.service.js`) | None | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-media-and-memory-security.js` | Media URL signing, bounded stores, webhook sig | Yes | Yes (`server.js` security helpers) | Partial (`test-phase2-security-remediation.test.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-message-cursor.js` | `/api/messages` composite cursor pagination | Yes | Yes (`server.js` + DB) | Partial (`test-pagination.js`) | Yes (Test DB; skips if down) | Yes (creates/cleans messages) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-meta-ctwa-attribution.test.js` | Meta Click-to-WhatsApp referral attribution | Yes | Yes (`metaAdsHandler.js` + `server.js` + DB) | None | Yes (Test DB) | Yes (creates/cleans leads/notes) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-meta-message-status.js` | Meta WhatsApp sent/delivered/read ticks | Yes | Yes (`db.js` message status progression) | None | Yes (Test DB) | Yes (creates/cleans messages) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-meta-token-security.js` | Static scan for hardcoded Meta tokens | Yes | Yes (static source scan) | None | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-pagination.js` | `/api/leads` & `/api/messages` pagination/isolation | Yes | Yes (`server.js` + DB) | Partial (`test-message-cursor.js`) | Yes (Test DB; skips if down) | No (read-only) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-permission-resolution.test.js` | Exam capability registry & deny/delegation | Yes | Yes (`examPolicy.js`) | Partial (`test-security-policy.test.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-phase2-security-remediation.test.js` | Phase 2 security fixes (webhook sig, CORS, RBAC) | Yes | Yes (`server.js` + DB) | Partial (`test-media-and-memory-security.js`) | Yes (Test DB) | Yes (creates/cleans test data) | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-phonetic-composer.js` | Tamil & Sinhala phonetic transliteration | Yes | Yes (`frontend/.../phoneticConverter.ts`) | `npm run test:phonetic` | No | No | Yes | `REVIEW` (move to `frontend/tests/` or keep cross-pkg) |
| `backend/test-pipeline-dynamic-stages.test.js` | Dynamic pipeline stages API & persistence | Yes | Yes (`server.js` spawn + DB) | Partial (`test-super-admin-settings.js`) | Yes (Test DB) | Yes (creates/cleans stages) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-realtime-media-sync.js` | Meta CDN redirect, SSE media ready, audio conv | Yes | Yes (`whatsappMedia.js`, `audioConverter.js`) | Partial (`test-inbound-media.js`) | No (Prisma/fetch doubles) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-remediation-m2.test.js` | M2 student routes & device policy integration | No | Yes (`studentRoutes.js`, `studentAccess.js`) | `test-challenger-m2-remediation-stress.test.js` | No (memory exam store) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-runtime-config.test.js` | Signing secret validation in prod vs test | No | Yes (`runtimeConfig.js`) | None | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-security-hardening.js` | Prod auth & boundary hardening | Yes | Yes (`server.js` helpers) | Partial (`test-auth-security.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-security-permissions.js` | Role/delegation HTTP & DB permissions | Yes | Yes (`server.js` + DB) | Partial (`test-user-management.js`) | Yes (Test DB) | Yes (creates/cleans test users) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-security-policy.test.js` | `securityPolicy.js` deny/allow/immutable rules | No | Yes (`securityPolicy.js`) | Partial (`test-permission-resolution.test.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-security-reconciliation.test.js` | Dept init, `enc:v1:`→`scrypt`, atomic user create | No | Yes (`server.js` + `secretHash.js` + DB) | Partial (`test-credential-migration...`) | Yes (Test DB) | Yes (creates/cleans test users) | Yes | `ORGANIZE` → `backend/tests/security/` |
| `backend/test-sender-audit.js` | Sender ID & Sri Lanka time audit formatting | Yes | **No** (inline mock only, 0 `src/` imports) | None | No | No | Yes | `REVIEW` (inline simulation, no prod import) |
| `backend/test-settings-foundation.test.js` | System settings foundation API & RBAC | Yes | Yes (`server.js` + DB) | Partial (`test-super-admin-settings.js`) | Yes (Test DB) | Yes (creates/cleans settings) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-super-admin-settings.js` | Super Admin settings, stages, courses, treatments | Yes | Yes (`server.js` + DB) | Partial (`test-settings-foundation.test.js`) | Yes (Test DB) | Yes (creates/cleans settings) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-user-credential-hashing.test.js` | `secretHash.js` scrypt & reversible encryption | No | Yes (`secretHash.js`) | Partial (`test-security-reconciliation.test.js`) | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/test-user-management.js` | User management HTTP RBAC & negative tests | Yes | Yes (`server.js` + DB) | Partial (`test-security-permissions.js`) | Yes (Test DB) | Yes (creates/cleans test users) | Yes | `ORGANIZE` → `backend/tests/integration/` |
| `backend/test-whatsapp-connections.js` | WhatsApp multi-brand connections & Graph mock | Yes | Yes (`whatsappConnectionRoutes.js`) | None | No (mock `fetch`) | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/tests/patientAssessment.test.js` | Patient assessment MIME magic-bytes & storage | No | Yes (`patientAssessmentStorage.js`) | None | No | No | Yes | `ORGANIZE` → `backend/tests/unit/` |
| `backend/tests/e2e/fixtures/actors.js` | Canonical 5-role actors for UAT/Challenger | No | Supporting fixture | Used by `uat*`, `tier*`, `challenger-m2` | No | No | Yes | `KEEP-Supporting` |
| `backend/tests/e2e/fixtures/payloads.js` | Sample payload factories for UAT | No | Supporting fixture | Used by `uat*` | No | No | Yes | `KEEP-Supporting` |
| `backend/tests/e2e/fixtures/testHarness.js` | In-memory `TestStore`, MCQ/Exam engines | No | Supporting harness | Used by `uat*`, `tier*`, `challenger-m2` | No | No | Yes | `KEEP-Supporting` |
| `backend/tests/e2e/run-all-uat.js` | Master runner for `uat01`-`20` & `tier1`-`4` | No | Runner script | Runs 24 E2E suites | No | No | Yes | `KEEP-Supporting` |
| `backend/tests/e2e/tier1-feature-coverage.test.js` | Tier 1 feature coverage across exam/access | No | Yes (via `TestStore`) | Overlaps `uat01`-`20` | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/tier2-boundary-corner-cases.test.js` | Tier 2 boundary & corner cases | No | Yes (via `TestStore`) | Overlaps `challenger-*` | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/tier3-cross-feature-combinations.test.js` | Tier 3 cross-feature multi-module flows | No | Yes (via `TestStore`) | Overlaps `uat*` | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/tier4-real-world-e2e-scenarios.test.js` | Tier 4 real-world E2E exam scenarios | No | Yes (via `TestStore`) | Overlaps `uat*` | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat01-sales-handoff.test.js` | UAT 01: Sales inquiry → Exam handoff | No | Yes (`ExamOperations`) | Partial (`challenger-m1`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat02-manager-accept-assign.test.js` | UAT 02: Exam manager accept & assign | No | Yes (`ExamOperations`) | Partial (`challenger-m1`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat03-officer-work-delivery.test.js` | UAT 03: Officer work delivery | No | Yes (`ExamOperations`) | Partial (`challenger-m1`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat04-reassign-return-reason.test.js` | UAT 04: Reassign & return reason | No | Yes (`ExamOperations`) | Partial (`challenger-m1`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat05-student-provisioning.test.js` | UAT 05: Student account provisioning | No | Yes (`StudentAccess`) | Partial (`challenger-m2`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat06-repeat-purchase-linking.test.js` | UAT 06: Repeat purchase identity linking | No | Yes (`StudentAccess`) | Partial (`challenger-m2`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat07-two-device-gating.test.js` | UAT 07: Two-device registration gating | No | Yes (`StudentAccess`) | Partial (`challenger-m2-device`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat08-single-session-concurrency.test.js` | UAT 08: Single concurrent session | No | Yes (`StudentAccess`) | Partial (`challenger-m2-device`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat09-third-device-replacement.test.js` | UAT 09: Third device block & replacement | No | Yes (`StudentAccess`) | Partial (`challenger-m2-device`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat10-receipt-upload-gating.test.js` | UAT 10: Receipt upload leaves locked | No | Yes (`ExamOperations`) | Partial (`challenger-m1`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat11-finance-payment-verification.test.js` | UAT 11: Finance payment verification | No | Yes (`ExamOperations`) | Partial (`challenger-m1`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat12-maker-checker-segregation.test.js` | UAT 12: Maker-checker segregation | No | Yes (`ExamOperations`) | Partial (`challenger-m1`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat13-manager-approval-activation.test.js` | UAT 13: Final manager release & activation | No | Yes (`ExamOperations`+`StudentAccess`) | Partial (`tier3`/`tier4`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat14-dynamic-masters-management.test.js` | UAT 14: Dynamic masters RBAC | No | Yes (`examPolicy.js`, `roleMatrix.js`) | Partial (`test-academic-content-rbac`) | No | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat15-academic-draft-rbac.test.js` | UAT 15: Academic draft multi-stage RBAC | No | Yes (`roleMatrix.js`) | Partial (`test-academic-content-rbac`) | No | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat16-mcq-practice-validation.test.js` | UAT 16: Interactive MCQ validation | No | Yes (`InteractiveMcqValidator` fixture) | None | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat17-timed-mock-exam-engine.test.js` | UAT 17: Timed mock exam engine | No | Yes (`TimedMockExamEngine` fixture) | None | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat18-portal-pdf-watermarking.test.js` | UAT 18: Portal access & PDF watermark | No | Yes (`StudentAccess` + `TestStore`) | Partial (`tier4`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat19-immutable-audit-trail.test.js` | UAT 19: Immutable audit logging | No | Yes (`ExamOperations` + `TestStore`) | Partial (`challenger-m1-integrity`) | No (memory) | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `backend/tests/e2e/uat20-role-perimeter-security.test.js` | UAT 20: Role perimeter & capability checks | No | Yes (`roleMatrix.js`) | Partial (`test-academic-content-rbac`) | No | No | Yes | `ORGANIZE` (already in `tests/e2e/`) |
| `frontend/tests/chunkRecovery.test.ts` | Stale dynamic chunk reload & cooldown | No | Yes (`chunkRecovery.ts`) | None | No | No | Yes | `KEEP-Supporting` (wire into `frontend` `test` script) |
| `frontend/tests/stageMetrics.test.ts` | Lead stage classification & Colombo day KPIs | No | Yes (`stageMetrics.ts`) | None | No | No | Yes | `KEEP-Supporting` (wire into `frontend` `test` script) |

---

## 4. Organization Recommendations (`ORGANIZE` — 78 files)

### 4.1 Path Moves (`current path -> recommended path`)

#### Frontend (`3` files)
Active tabs currently nested inside the dead `SuperAdminSettings/` directory should be relocated to `frontend/src/components/settings/` (and their imports in `AcademicSettingsSection.tsx`, `CrmIntelligencePanel.tsx`, `ClinicalSettingsSection.tsx`, and `EnterpriseSettingsHub.tsx` updated):
- `frontend/src/components/admin/SuperAdminSettings/CourseManagementTab.tsx` → `frontend/src/components/settings/CourseManagementTab.tsx`
- `frontend/src/components/admin/SuperAdminSettings/TreatmentManagementTab.tsx` → `frontend/src/components/settings/TreatmentManagementTab.tsx`
- `frontend/src/components/admin/SuperAdminSettings/LabelManagementTab.tsx` → `frontend/src/components/settings/LabelManagementTab.tsx`

#### Root & Prisma (`3` files, plus optional `backend/docs/` consolidation)
- `MEDIA_STORAGE_INVESTIGATION.md` → `docs/audit/MEDIA_STORAGE_INVESTIGATION.md`
- `SUPABASE_EGRESS_AUDIT.md` → `docs/audit/SUPABASE_EGRESS_AUDIT.md`
- `backend/prisma/consolidate.js` → `backend/scripts/consolidate.js`
- *(Optional)* `backend/docs/*` (`6` files) → `docs/backend/*`

#### Backend Tests (`48` files to move; `24` files already in `backend/tests/e2e/`)
- **To `backend/tests/unit/` (`19` files):** `backend/test-24h-window.js`, `backend/test-ahc-company.js`, `backend/test-appointments.js`, `backend/test-challenger-m1-integrity.test.js`, `backend/test-challenger-m1-statemachine.test.js`, `backend/test-challenger-m2-device.test.js`, `backend/test-challenger-m2-identity.test.js`, `backend/test-cras-contact-creation.js`, `backend/test-csv-and-bulk-paste.js`, `backend/test-inbound-media.js`, `backend/test-invitation-mailer.test.js`, `backend/test-marketing-foundation.js`, `backend/test-marketing-interest.js`, `backend/test-realtime-media-sync.js`, `backend/test-remediation-m2.test.js`, `backend/test-user-credential-hashing.test.js`, `backend/test-whatsapp-connections.js`, `backend/tests/patientAssessment.test.js` (note: also update relative imports and `backend/scripts/run-tests.js` `ALL_SUITES` paths when moving).
- **To `backend/tests/integration/` (`16` files):** `backend/test-automation-and-custom-fields.test.js`, `backend/test-challenger-m2-remediation-stress.test.js`, `backend/test-consent-governance.js`, `backend/test-e2e-workflow-matrix.js`, `backend/test-lead-assignment.js`, `backend/test-marketing-e2e.js`, `backend/test-message-cursor.js`, `backend/test-meta-ctwa-attribution.test.js`, `backend/test-meta-message-status.js`, `backend/test-pagination.js`, `backend/test-pipeline-dynamic-stages.test.js`, `backend/test-security-permissions.js`, `backend/test-settings-foundation.test.js`, `backend/test-super-admin-settings.js`, `backend/test-user-management.js`.
- **To `backend/tests/security/` (`13` files):** `backend/test-academic-content-rbac.test.js`, `backend/test-auth-bypass-remediation.test.js`, `backend/test-auth-security.js`, `backend/test-authorization-service.test.js`, `backend/test-credential-migration-and-rate-limits.test.js`, `backend/test-database-policy.js`, `backend/test-login-security.js`, `backend/test-media-and-memory-security.js`, `backend/test-meta-token-security.js`, `backend/test-permission-resolution.test.js`, `backend/test-phase2-security-remediation.test.js`, `backend/test-runtime-config.test.js`, `backend/test-security-hardening.js`, `backend/test-security-policy.test.js`, `backend/test-security-reconciliation.test.js`.
- **Already in `backend/tests/e2e/` (`24` test files + `4` supporting files):** `tier1`-`tier4` and `uat01`-`uat20` remain in `backend/tests/e2e/`.

### 4.2 Phase 6 Recommended Folder Structure

```text
whatsapp_crm/
├── .github/
│   ├── CI.md
│   └── workflows/quality-gates.yml
├── docs/
│   ├── PROJECT_FILE_AUDIT.md
│   ├── audit/
│   │   ├── MEDIA_STORAGE_INVESTIGATION.md
│   │   └── SUPABASE_EGRESS_AUDIT.md
│   └── backend/                      # (optional) consolidated from backend/docs/
├── backend/
│   ├── server.js
│   ├── webhook-standalone.js
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── schema.test.prisma
│   │   ├── seed.js
│   │   └── migrations/
│   ├── data/
│   ├── scripts/                      # includes consolidate.js & active ops/test runners
│   ├── src/
│   └── tests/
│       ├── unit/                     # pure-logic & mocked-store suites
│       ├── integration/              # DB/HTTP integration suites
│       ├── security/                 # auth, RBAC, credential, policy suites
│       └── e2e/                      # uat01-20, tier1-4, fixtures/, run-all-uat.js
└── frontend/
    ├── public/
    ├── src/
    │   └── components/
    │       └── settings/             # CourseManagementTab, TreatmentManagementTab, LabelManagementTab
    └── tests/                        # wired into frontend/package.json "test" script
```

---

## 5. Duplicate and Legacy Files

| File / Group | Evidence | Replacement / Current Owner |
|---|---|---|
| `frontend/src/App.css` | Vite starter template CSS; `0` imports anywhere | Tailwind / active app styles |
| `frontend/src/assets/{hero.png,logo.png,react.svg,vite.svg}` | Vite starter assets; `0` imports; app uses `public/logo.png` | `frontend/public/logo.png` |
| `frontend/public/{favicon.svg,icons.svg,cras-logo.jpg,logo.jpg,logo.svg}` | `0` active references; app uses `.png` equivalents | `frontend/public/cras-logo.png`, `frontend/public/logo.png` |
| `frontend/src/components/admin/CoordinatorsManager.tsx` | `0` imports | `frontend/src/components/admin/user-management/UserManagementView.tsx` |
| `frontend/src/components/admin/SuperAdminSettings/{SuperAdminSettingsView,AdminAccountsTab,StageManagementTab}.tsx` | `App.tsx:30` lazy-imports `SuperAdminSettingsView` but never renders it | `EnterpriseSettingsHub` |
| `frontend/src/components/appointments/AppointmentBookingModal.tsx` | `0` imports | `BookUpdateAppointmentModal.tsx` |
| `frontend/src/components/appointments/AppointmentSchedulerView.tsx` + `RoomManagerModal.tsx` | `AppointmentSchedulerView` has `0` imports; `RoomManagerModal` is only imported by it | `AppointmentBookingsView.tsx` |
| `frontend/src/components/chat/CustomerProfileCard.tsx` + `WhatsAppCallModal.tsx` | `CustomerProfileCard` has `0` imports; `WhatsAppCallModal` is only imported by it | `LeadInfoPanel.tsx` |
| `frontend/src/components/ui/calendar.tsx` | Duplicate datepicker (`react-day-picker`) used only by `PublicPatientAssessmentPortal.tsx` | `AppDatePicker` (`flatpickr`) |
| `backend/prisma/schema.sql` | Legacy MySQL DDL with `0` references | PostgreSQL + `backend/prisma/schema.prisma` |
| `backend/src/marketing/consent.service.js` | 1-line re-export shim | `backend/src/modules/marketing/services/consent.service.js` (keep shim while `marketing/conversion.js` imports it) |
| `backend/nodemon.json` | Unused by `backend/package.json` (`dev` uses `node --watch server.js`) | Node built-in `--watch` |
| `backend/test-ahc-company.js` & `backend/test-remediation-m2.test.js` | Partial overlap with `test-cras-contact-creation.js` and `test-challenger-m2-remediation-stress.test.js` | Candidate for future consolidation |

---

## 6. Safe Removal Candidates (`SAFE TO REMOVE` — 45 files)

All `45` files below were verified to have `0` active imports, `0` route mounts, `0` `package.json` script references, and `0` dynamic asset references (or are gitignored local upload artifacts).

### 6.1 Frontend (`27` files)
- **Verification checks performed:** Traced static/lazy imports from `frontend/src/main.tsx` and `frontend/src/App.tsx`, CSS imports, and `public/` asset URLs across `frontend/` and `backend/`.
- **Obsolete CSS (`1`):** `frontend/src/App.css`.
- **Unused `src/assets/` (`4`):** `frontend/src/assets/hero.png`, `frontend/src/assets/logo.png`, `frontend/src/assets/react.svg`, `frontend/src/assets/vite.svg`.
- **Unused/Legacy Components & Utils (`14`):**
  - `frontend/src/components/admin/CoordinatorsManager.tsx`
  - `frontend/src/components/admin/security/AccessRequestsTab.tsx`
  - `frontend/src/components/admin/security/OverviewTab.tsx`
  - `frontend/src/components/admin/security/ModuleAccessTab.tsx` + `ModuleAccessDrawer.tsx` (only imported by dead `ModuleAccessTab.tsx`)
  - `frontend/src/components/admin/security/UserPermissionsTab.tsx` + `UserPermissionDrawer.tsx` (only imported by dead `UserPermissionsTab.tsx`)
  - `frontend/src/components/appointments/AppointmentBookingModal.tsx`
  - `frontend/src/components/appointments/AppointmentSchedulerView.tsx` + `RoomManagerModal.tsx` (only imported by dead `AppointmentSchedulerView.tsx`)
  - `frontend/src/components/chat/CustomerProfileCard.tsx` + `WhatsAppCallModal.tsx` (only imported by dead `CustomerProfileCard.tsx`)
  - `frontend/src/components/chat/SessionWindowBadge.tsx`
  - `frontend/src/utils/phoneticConverter.ts` (`0` frontend imports; see `test-phonetic-composer.js` in Section 7)
- **Dead `SuperAdminSettings` View (`3`):** `frontend/src/components/admin/SuperAdminSettings/SuperAdminSettingsView.tsx`, `AdminAccountsTab.tsx`, `StageManagementTab.tsx` (also remove dead lazy import at `frontend/src/App.tsx:30`).
- **Unused `public/` Assets (`5`):** `frontend/public/favicon.svg`, `frontend/public/icons.svg`, `frontend/public/cras-logo.jpg`, `frontend/public/logo.jpg`, `frontend/public/logo.svg`.

### 6.2 Backend & Repo (`18` files)
- **Verification checks performed:** Checked `backend/server.js` → `src/app.js` → `src/legacyServer.js` route mounts, `require`/`import` graphs, `package.json` scripts, and test imports.
- **Dead Backend Module (`1`):** `backend/src/marketing/scope.js` (`0` imports/references anywhere, including tests).
- **Legacy DDL (`1`):** `backend/prisma/schema.sql` (`0` references; PostgreSQL uses `schema.prisma`).
- **Broken/Hardcoded Root Scripts (`6`):**
  - `scripts/database/inspect-courses.mjs`, `inspect-exam-columns.mjs`, `inspect-exam-data.mjs`, `read-courses.mjs` (`0` refs; hardcoded `D:/whatsapp_crm-main`).
  - `scripts/database/verify-db.mjs` (`0` refs; broken relative import `./backend/src/db.js`).
  - `scripts/release/make_zip.ps1` (`0` refs; hardcoded `d:\whatsapp_crm-main` and `2026-10-27`).
- **Gitignored Local Uploads (`10`):** `backend/public/uploads/*` (`8` files) and `public/uploads/*` (`2` files).

---

## 7. Files Requiring User Decision (`REVIEW` — 39 files)

1. **`frontend/public/course-images/*.png` (`9` files):** `0` code references in `frontend/` or `backend/`.
   - *Question:* Do any live PostgreSQL `Course` records store `/course-images/...` URLs? If not, can these `9` images be quarantined and removed?
2. **`frontend/src/backend-reference/README.md` (`1` file):** Outdated NestJS architecture document located inside `frontend/src/`.
   - *Question:* Should this be moved to `docs/` as historical reference or deleted?
3. **`frontend/src/components/ui/calendar.tsx` (`1` file):** Duplicate `react-day-picker` component used only by `PublicPatientAssessmentPortal.tsx`, while the rest of the app uses `AppDatePicker` (`flatpickr`).
   - *Question:* Should `PublicPatientAssessmentPortal.tsx` be migrated to `AppDatePicker` so `calendar.tsx` (and `react-day-picker` if unused) can be removed?
4. **Inline-Simulation-Only Tests (`4` files):** `backend/test-bell-notification.js`, `backend/test-company-pipelines.js`, `backend/test-company-switching.js`, `backend/test-sender-audit.js` are in `npm test` (`ALL_SUITES`) but import **zero** production `src/` modules.
   - *Question:* Should these `4` suites be rewritten to test real `backend/src/` modules, or removed from `ALL_SUITES` and quarantined?
5. **Uncleaned DB-Mutating Test (`1` file):** `backend/test-access-requests.test.js` mutates `coordinator` user memberships in the test DB without full restoration and is not idempotent.
   - *Question:* Should we add full membership-restoration cleanup and move it into `backend/tests/integration/`, or retire it?
6. **Cross-Package Phonetic Test (`1` file):** `backend/test-phonetic-composer.js` tests `frontend/src/utils/phoneticConverter.ts` (which has `0` active frontend imports) and is duplicated by `npm run test:phonetic`.
   - *Question:* Is the Tamil/Sinhala phonetic composer feature still planned for the frontend? If yes, move the test to `frontend/tests/` and remove `test:phonetic`; if no, remove both `phoneticConverter.ts` and `test-phonetic-composer.js`.
7. **Unmounted / Test-Only Backend Modules (`6` files):**
   - `backend/src/companyRoutes.js` (`1016` lines, `0` importers, not mounted in `legacyServer.js`), `backend/src/apiErrors.js` (only imported by `companyRoutes.js`), and `backend/src/authorizationService.js` (only imported by `companyRoutes.js` and `test-authorization-service.test.js`).
     - *Question:* Is `companyRoutes.js` unfinished/future multi-company API work to keep, or superseded legacy code to remove?
   - `backend/src/examPolicy.js` (`0` non-test importers; `10` test importers), `backend/src/roleMatrix.js` (`0` non-test importers; `4` test importers), `backend/src/whatsappWindow.js` (`0` non-test importers; `1` test importer).
     - *Question:* Are these modules intended to be wired into production routes soon, or are they orphaned policy helpers?
8. **One-Off Backend Scripts (`16` files in `backend/scripts/`):** `add-mock-per-question-time.cjs`, `apply-marketing-migrations.js`, `import-profession-course-catalog.cjs`, `inspect-exam-courses.cjs`, `inspect-mcq-rows.cjs`, `inspect-mcq-schema.cjs`, `inspect-mock-schema.cjs`, `inspect-mock-tests.cjs`, `repair-mcq-course-links.cjs`, `run-exam-ops-migration.js`, `run-rbac-migration.js`, `run-settings-migration.js`, `seed_cras_courses.js`, `seed-qa-data.mjs`, `seed-two-nurse-mock-questions.cjs`, `verify-profession-catalog.cjs` (`0` `package.json`/code/test refs).
   - *Question:* Which of these one-off inspection/migration/seed scripts are still needed for ops runbooks vs. safe to archive/remove?

---

## 8. Risk Assessment (`LOW`, `MEDIUM`, `HIGH`)

| Risk Level | Items | Rationale & Mitigation |
|---|---|---|
| **LOW** | `45` `SAFE TO REMOVE` files (`App.css`, starter `src/assets/*`, dead `frontend` tabs/modals with `0` imports, `backend/src/marketing/scope.js`, `schema.sql`, broken `scripts/database/*`, `make_zip.ps1`, gitignored `uploads/*`), moving `MEDIA_STORAGE_INVESTIGATION.md` & `SUPABASE_EGRESS_AUDIT.md` | Zero runtime or test references; trivial git revert if needed. Still quarantine before permanent deletion. |
| **MEDIUM** | Relocating `3` active tabs out of `SuperAdminSettings/`; moving `48` `backend/test-*` files into `backend/tests/{unit,integration,security}/`; removing unused `frontend/package.json` deps (`lamejs`, `qrcode`, `react-is`, `react-flatpickr`) | Requires updating relative import paths, `backend/scripts/run-tests.js` `ALL_SUITES`, `frontend/App.tsx:30`, and `vite.config.ts` `manualChunks`, followed by full build + `npm test` verification. |
| **HIGH** | Removing any `REVIEW` items (`public/course-images/*`, `companyRoutes.js`, `examPolicy.js`, `roleMatrix.js`, `whatsappWindow.js`, `16` one-off `backend/scripts/*`, `phoneticConverter.ts`, or `4` inline-simulation tests) | May break database-stored image URLs, planned/in-progress features, ops runbooks, or test coverage expectations. **Do not touch without explicit user sign-off.** |

---

## 9. Final Prioritized Cleanup Plan

> **Phase 8 Quarantine Rule:** During cleanup execution, **DO NOT** permanently delete files in the first pass. Move removal candidates into a temporary quarantine/archive branch or folder, run full build and test verification, and **DO NOT** delete, move, or modify any other files outside the approved plan.

1. **Priority 1 — Quarantine `LOW`-Risk `SAFE TO REMOVE` Files (`45` files):**
   - Remove dead lazy import in `frontend/src/App.tsx:30` only after user approves cleanup phase; quarantine the `27` frontend dead files and `18` backend/repo dead files.
   - Verify: `frontend` production build (`npm run build`) and `backend` `npm test` pass.
2. **Priority 2 — Reorganize Active Files (`ORGANIZE` — `78` files):**
   - Move `3` active settings tabs into `frontend/src/components/settings/` and update `4` importer files.
   - Move `MEDIA_STORAGE_INVESTIGATION.md` and `SUPABASE_EGRESS_AUDIT.md` to `docs/audit/`, and `backend/prisma/consolidate.js` to `backend/scripts/consolidate.js`.
   - Move `48` backend test files into `backend/tests/{unit,integration,security}/`, update relative imports and `backend/scripts/run-tests.js` `ALL_SUITES`, and wire `frontend/package.json` `"test"` script to `frontend/tests/*.test.ts`.
3. **Priority 3 — Resolve `REVIEW` Items (`39` files) & Dependency Cleanup:**
   - Obtain user answers to the `8` decision items in Section 7.
   - Prune unused `frontend/package.json` dependencies (`lamejs`, `qrcode`, `react-is`, `react-flatpickr`, `@types/qrcode`, `@types/react-flatpickr`) and clean up `vite.config.ts` `manualChunks` + redundant root `package.json` dependencies after build verification.
4. **Priority 4 — Post-Quarantine Finalization:**
   - After CI/build/`npm test`/`run-all-uat.js` pass on the quarantined state, permanently delete quarantined files in a dedicated commit.
