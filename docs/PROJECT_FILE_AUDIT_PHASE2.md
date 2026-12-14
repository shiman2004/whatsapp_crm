# Project File Audit Report — Phase 2 Verification (Phase F)

> **Audit Mode:** Strictly READ-ONLY (no files modified, moved, or deleted; no `.env` values or patient file contents read)  
> **Sources:** Board verification reports `#16` (`frontend-auditor`), `#17` (`backend-auditor`), and `#18` (`test-auditor`), reconciling `docs/PROJECT_FILE_AUDIT.md`  
> **Classifications Used:** `KEEP`, `ORGANIZE`, `QUARANTINE CANDIDATE`, `REVIEW`, `BLOCKED`

---

## 1. Verified Decisions for All 8 Outstanding Questions

Reconciling the 8 decision items raised in Section 7 of `docs/PROJECT_FILE_AUDIT.md`:

| # | Item | Phase 2 Verified Decision | Classification | Evidence |
|---|---|---|---|---|
| 1 | `frontend/public/course-images/*.png` (`9` files) | Confirmed retained per `#15` / `#16` | `KEEP` | Retained as supporting course assets (live DB `Course` URLs remain uninspected in read-only mode). |
| 2 | `frontend/src/backend-reference/README.md` (`1` file) | Move out of `frontend/src/` to `docs/reference/` | `ORGANIZE` | `0` code imports in `frontend/src/`; outdated NestJS reference doc. |
| 3 | `frontend/src/components/ui/calendar.tsx` (`1` file) | Confirmed retained per `#15` / `#16` | `KEEP` | Actively imported by `PublicPatientAssessmentPortal.tsx`. |
| 4 | Inline-simulation tests (`4` files: `test-bell-notification.js`, `test-company-pipelines.js`, `test-company-switching.js`, `test-sender-audit.js`) | Rewrite against real `backend/src/` modules or retire from `ALL_SUITES` | `REVIEW` | `#18` verified `0` `src/` imports; none of their simulated helper names exist in `backend/src/` or `backend/server.js`. |
| 5 | `backend/test-access-requests.test.js` (`1` file) | Add `try/finally` membership restoration, then move to `backend/tests/integration/` | `REVIEW` | `#18` verified lines 18–59 mutate `coordinator` memberships without restoring them on line 61. |
| 6 | `backend/test-phonetic-composer.js` (`1` file) + `frontend/src/utils/phoneticConverter.ts` (`1` file) | `phoneticConverter.ts` is `KEEP` (tested by `test-phonetic-composer.js`); move test to `frontend/tests/phoneticConverter.test.ts` and drop redundant `test:phonetic` script | `KEEP` (`phoneticConverter.ts`) / `REVIEW` (`test-phonetic-composer.js`) | `#16` & `#18` confirmed active cross-package test coverage; `test:phonetic` duplicates `ALL_SUITES`. |
| 7 | Unmounted / test-only `backend/src/` modules (`6` files: `companyRoutes.js`, `apiErrors.js`, `authorizationService.js`, `examPolicy.js`, `roleMatrix.js`, `whatsappWindow.js`) | Needs product/engineering owner sign-off | `REVIEW` | `companyRoutes.js` (`1016` lines) is unmounted; `examPolicy.js`, `roleMatrix.js`, `whatsappWindow.js` have `0` non-test importers (`10`, `4`, `1` test importers respectively). |
| 8 | `16` `backend/scripts/` files | `1` resolved (`seed-qa-data.mjs` → `KEEP`); `15` remain `REVIEW` (5 migrations, 1 repair, 3 one-off seeds/imports, 6 ops-inspect/verify) | `KEEP` (`1`) / `REVIEW` (`15`) | `#17` verified `seed-qa-data.mjs` is the deterministic QA fixture seeder cited in `PHASE_3_FINAL_QA_REPORT.md`; remaining `15` have `0` `package.json`/code/test refs. |

---

## 2. Exact File Inventory (Reconciled 534 Deduplicated Files)

Excludes `node_modules/`, `dist/`, `build/`, `.git/`, generated Prisma client, and `logs/`.

| Audit Scope | Total | `KEEP` | `ORGANIZE` | `REVIEW` | `QUARANTINE CANDIDATE` | `BLOCKED` |
|---|---:|---:|---:|---:|---:|---:|
| **Frontend** (`frontend/`, incl. `2` `frontend/tests/`) | **236** | 206 *(169 Ess. + 37 Supp.)* | 4 | 0 | 26 | 0 |
| **Backend Tests** (`backend/test-*` + `backend/tests/`) | **82** | 4 *(Supp.)* | 72 | 6 | 0 | 0 |
| **Backend Non-Test, Root, CI/CD & Docs** | **216** | 174 *(92 Ess. + 82 Supp.)* | 3 | 21 | 8 | 10 |
| **Deduplicated Repository Total** | **534** | **384** | **79** | **27** | **34** | **10** |

---

## 3. Count Discrepancies Reconciled vs `docs/PROJECT_FILE_AUDIT.md`

| Category | Phase 1 (`PROJECT_FILE_AUDIT.md`) | Phase 2 (`PROJECT_FILE_AUDIT_PHASE2.md`) | Delta | Exact Reason for Change |
|---|---:|---:|---:|---|
| `KEEP` | 372 *(261 Ess. + 111 Supp.)* | **384** *(261 Ess. + 123 Supp.)* | **+12** | `+9` `public/course-images/*.png`, `+1` `calendar.tsx`, `+1` `phoneticConverter.ts` (moved from `REVIEW`/`SAFE TO REMOVE`), `+1` `backend/scripts/seed-qa-data.mjs` (moved from `REVIEW`). |
| `ORGANIZE` | 78 | **79** | **+1** | `+1` `frontend/src/backend-reference/README.md` (moved from `REVIEW` → `ORGANIZE` to `docs/reference/`). |
| `REVIEW` | 39 | **27** | **-12** | `-11` frontend `REVIEW` items resolved (`9` `course-images`, `1` `calendar.tsx`, `1` `README.md`), `-1` `backend/scripts/seed-qa-data.mjs` resolved to `KEEP`. |
| `QUARANTINE CANDIDATE` *(was `SAFE TO REMOVE`)* | 45 | **34** | **-11** | `-1` `phoneticConverter.ts` (actively tested by `test-phonetic-composer.js`), `-10` local upload files (`8` `backend/public/uploads/*` + `2` `public/uploads/*`) reclassified to `BLOCKED`. |
| `BLOCKED` | 0 | **10** | **+10** | `8` `backend/public/uploads/*` + `2` `public/uploads/*` blocked from removal per Phase B patient/runtime media protection rule. |
| **Total** | **534** | **534** | **0** | All 534 deduplicated files reconciled. |

---

## 4. Database Verification Status

- **Live / Production Database:** **Uninspected** (strictly read-only file audit; no production DB queries were executed).
- **Implications:**
  - Whether any live PostgreSQL `Course` rows reference `/course-images/*.png` URLs remains unverified; keeping `public/course-images/*.png` (`KEEP`) avoids any risk of broken course thumbnails.
  - Before retiring any of the `15` `REVIEW` `backend/scripts/` files (migrations, repair, seeds, or ops-inspectors), confirm against the live schema/ops runbooks that they are no longer needed.
- **Test Database (`TEST_DATABASE_URL`):** Not executed during this read-only audit; `backend/test-access-requests.test.js` was statically verified to mutate `coordinator` memberships without full restoration.

---

## 5. Test Coverage Improvements

1. **Broken Module Imports in Challenger & UAT Suites (Critical Finding from `#18`):**
   - `backend/src/examOperations.js`, `backend/src/studentAccess.js`, `backend/src/studentRoutes.js`, `backend/src/examOperationsRoutes.js`, and `backend/src/examStore.js` **do not exist** in `backend/src/` (only `examPolicy.js` and `studentDatabaseRoutes.js` exist).
   - Consequently, all `5` `test-challenger-*` suites, `test-remediation-m2.test.js`, `backend/tests/e2e/fixtures/testHarness.js`, `tier1`-`tier4`, and `uat01`-`uat13`, `uat18`, `uat19` will fail on import if executed as-is.
2. **Four Inline-Simulation Tests (`0` `src/` imports):**
   - `test-bell-notification.js` → rewrite against `src/legacyServer.js` (unread/notification endpoints) + `src/authorizationService.js` (`authorize`, `buildSecureWhereClause`).
   - `test-company-pipelines.js` & `test-company-switching.js` → rewrite against `src/companyConfig.js` (`COMPANIES`, `resolveCompany`, `resolveLeadCompany`), `src/companyRoutes.js`, `src/authorizationService.js`, and `src/legacyServer.js`.
   - `test-sender-audit.js` → rewrite against `src/legacyServer.js` (message sender metadata/sanitization) + `src/securityAudit.js`.
3. **`backend/test-access-requests.test.js` Repeatability Fix:**
   - Snapshot `const prev = await getUserMemberships(prisma, testUser.id)` before mutating lines 18–59, and wrap lines 25–58 in `try { ... } finally { ... }` to restore `saveUserMemberships(prisma, testUser.id, { companies: prevActiveCompanies, defaultCompany: prevDefaultCompany })` and delete `prisma.accessRequest` if `request?.id` was created.
4. **`backend/tests/patientAssessment.test.js`:**
   - Valid `node:test` unit suite for `src/patientAssessmentStorage.js` (no DB/network); move to `backend/tests/unit/` and update `../src/` → `../../src/`.
5. **`backend/test-phonetic-composer.js`:**
   - Move to `frontend/tests/phoneticConverter.test.ts` (update import to `../src/utils/phoneticConverter.ts`), wire `frontend/package.json` `"test"` script to `frontend/tests/*.test.ts`, and remove the redundant `test:phonetic` script in `backend/package.json`.

---

## 6. Security and Data Risks

- **Local Upload Folders — `BLOCKED` (`10` files):**
  - `backend/public/uploads/` (`8` files: `.jpg`, `.png`, `.ogg`, `.pdf` up to ~2.49 MB) and `public/uploads/` (`2` files: `.jpg`) are gitignored (`.gitignore` lines 37–38) and untracked in git (`git ls-files` = `0`). Per Phase B, they are **`BLOCKED`** from removal to prevent loss of local runtime or patient media.
- **`.env`, Migrations, Auth & Audit Protection:**
  - `backend/.env`, `backend/.env.test`, root `.env`, `backend/prisma/migrations/*.sql` (`29` files), `backend/prisma/schema.prisma`, `backend/src/securityAudit.js`, and all auth/RBAC modules remain strictly `KEEP` and untouched.
  - Moving `15` security test files into `backend/tests/security/` must preserve `backend/scripts/run-tests.js` execution and `backend/src/testDbGuard.js` protections.

---

## 7. Proposed File Moves (`ORGANIZE` — 79 files)

### 7.1 Frontend (`4` moves) & Exact Importer Updates
- `frontend/src/components/admin/SuperAdminSettings/CourseManagementTab.tsx` → `frontend/src/components/settings/CourseManagementTab.tsx`
  - Update `frontend/src/components/settings/AcademicSettingsSection.tsx:15` (`'../admin/SuperAdminSettings/CourseManagementTab'` → `'./CourseManagementTab'`)
  - Update `frontend/src/components/chat/CrmIntelligencePanel.tsx:34` (`'../admin/SuperAdminSettings/CourseManagementTab'` → `'../settings/CourseManagementTab'`)
- `frontend/src/components/admin/SuperAdminSettings/TreatmentManagementTab.tsx` → `frontend/src/components/settings/TreatmentManagementTab.tsx`
  - Update `frontend/src/components/settings/ClinicalSettingsSection.tsx:13` (`'../admin/SuperAdminSettings/TreatmentManagementTab'` → `'./TreatmentManagementTab'`)
- `frontend/src/components/admin/SuperAdminSettings/LabelManagementTab.tsx` → `frontend/src/components/settings/LabelManagementTab.tsx`
  - Update `frontend/src/components/settings/EnterpriseSettingsHub.tsx:21` (`'../admin/SuperAdminSettings/LabelManagementTab'` → `'./LabelManagementTab'`)
- `frontend/src/backend-reference/README.md` → `docs/reference/README.md` (`0` code imports)

### 7.2 Root & Prisma (`3` moves)
- `MEDIA_STORAGE_INVESTIGATION.md` → `docs/audit/MEDIA_STORAGE_INVESTIGATION.md` (`0` external refs)
- `SUPABASE_EGRESS_AUDIT.md` → `docs/audit/SUPABASE_EGRESS_AUDIT.md` (`0` external refs)
- `backend/prisma/consolidate.js` → `backend/scripts/consolidate.js` (`0` code refs; cited in `PHASE_3_SECURITY_REMEDIATION_REPORT.md`)

### 7.3 Backend Tests (`48` moves; `24` already in `backend/tests/e2e/`)
- **To `backend/tests/unit/` (`18` moves):** `test-24h-window.js`, `test-ahc-company.js`, `test-appointments.js`, `test-challenger-m1-integrity.test.js`, `test-challenger-m1-statemachine.test.js`, `test-challenger-m2-device.test.js`, `test-challenger-m2-identity.test.js`, `test-cras-contact-creation.js`, `test-csv-and-bulk-paste.js`, `test-inbound-media.js`, `test-invitation-mailer.test.js`, `test-marketing-foundation.js`, `test-marketing-interest.js`, `test-realtime-media-sync.js`, `test-remediation-m2.test.js`, `test-user-credential-hashing.test.js`, `test-whatsapp-connections.js`, `tests/patientAssessment.test.js`.
- **To `backend/tests/integration/` (`15` moves):** `test-automation-and-custom-fields.test.js`, `test-challenger-m2-remediation-stress.test.js`, `test-consent-governance.js`, `test-e2e-workflow-matrix.js`, `test-lead-assignment.js`, `test-marketing-e2e.js`, `test-message-cursor.js`, `test-meta-ctwa-attribution.test.js`, `test-meta-message-status.js`, `test-pagination.js`, `test-pipeline-dynamic-stages.test.js`, `test-security-permissions.js`, `test-settings-foundation.test.js`, `test-super-admin-settings.js`, `test-user-management.js`.
- **To `backend/tests/security/` (`15` moves):** `test-academic-content-rbac.test.js`, `test-auth-bypass-remediation.test.js`, `test-auth-security.js`, `test-authorization-service.test.js`, `test-credential-migration-and-rate-limits.test.js`, `test-database-policy.js`, `test-login-security.js`, `test-media-and-memory-security.js`, `test-meta-token-security.js`, `test-permission-resolution.test.js`, `test-phase2-security-remediation.test.js`, `test-runtime-config.test.js`, `test-security-hardening.js`, `test-security-policy.test.js`, `test-security-reconciliation.test.js`.
- **Already in `backend/tests/e2e/` (`24`):** `tier1`-`tier4` and `uat01`-`uat20`.
- **Required Runner & Import Updates (`#18`):**
  - Update `backend/scripts/run-tests.js` `ALL_SUITES` from bare root filenames to `tests/{unit,integration,security}/...`.
  - Update relative imports (`./` → `../../`): `./src/...` (`42` files), `./server.js` (`15` files), `./scripts/...` (`2` files), `new URL('./src/...', import.meta.url)` (`2` files), `./tests/e2e/fixtures/...` → `../e2e/fixtures/...` (`3` files), and `patientAssessment.test.js` (`../src/...` → `../../src/...`). Note `test-meta-token-security.js` uses `path.resolve('server.js')` (requires `cwd=backend/`).

---

## 8. Proposed Quarantine Candidates (`QUARANTINE CANDIDATE` — 34 files)

### 8.1 Frontend (`26` files)
- **CSS (`1`):** `frontend/src/App.css`
- **Unused `src/assets/` (`4`):** `frontend/src/assets/hero.png`, `logo.png`, `react.svg`, `vite.svg`
- **Dead Components (`13`):**
  - `frontend/src/components/admin/CoordinatorsManager.tsx`
  - `frontend/src/components/admin/security/{AccessRequestsTab,OverviewTab,ModuleAccessTab,ModuleAccessDrawer,UserPermissionsTab,UserPermissionDrawer}.tsx` (`6`)
  - `frontend/src/components/appointments/{AppointmentBookingModal,AppointmentSchedulerView,RoomManagerModal}.tsx` (`3`)
  - `frontend/src/components/chat/{CustomerProfileCard,WhatsAppCallModal,SessionWindowBadge}.tsx` (`3`)
- **Dead `SuperAdminSettings` View (`3`):** `frontend/src/components/admin/SuperAdminSettings/{SuperAdminSettingsView,AdminAccountsTab,StageManagementTab}.tsx` *(requires removing unused lazy import at `frontend/src/App.tsx:30`)*
- **Unused `public/` Assets (`5`):** `frontend/public/{favicon.svg,icons.svg,cras-logo.jpg,logo.jpg,logo.svg}`

### 8.2 Backend & Repo (`8` files)
- `backend/src/marketing/scope.js` (`0` refs/imports anywhere)
- `backend/prisma/schema.sql` (`0` refs; legacy MySQL DDL)
- `scripts/database/{inspect-courses,inspect-exam-columns,inspect-exam-data,read-courses,verify-db}.mjs` (`5` files; `0` refs, hardcoded `D:/whatsapp_crm-main` or broken `./backend/src/db.js`)
- `scripts/release/make_zip.ps1` (`0` refs; hardcoded `d:\whatsapp_crm-main` & `2026-10-27`)

---

## 9. Dependency Recommendations (Phase E)

| Package | Location | Recommendation | Evidence & Build Impact |
|---|---|---|---|
| `react-is` (`^19.2.8` / `19.3.1`) | `frontend/package.json` | **`KEEP`** | `package-lock.json` shows `node_modules/recharts` depends on `react-is`. Removing it risks breaking `recharts` (`3.10.1`). |
| `lamejs` (`^1.2.1`) | `frontend/package.json` | **`QUARANTINE CANDIDATE` / Remove** | `0` imports anywhere, `dependents=[]` in lockfile; `0` build impact. |
| `qrcode` (`^1.5.4`) & `@types/qrcode` (`^1.5.6`) | `frontend/package.json` | **`QUARANTINE CANDIDATE` / Remove** | `0` imports anywhere (QR UI uses `lucide-react` `QrCode` + backend data URLs), `dependents=[]`; `0` build impact. |
| `react-flatpickr` (`^4.0.11`) & `@types/react-flatpickr` (`^3.8.11`) | `frontend/package.json` & `vite.config.ts:42` | **`QUARANTINE CANDIDATE` / Remove** | Neither is present in `package-lock.json` (`installed=False`), and `FlatpickrBase.tsx` imports `flatpickr` directly. Removing both + cleaning `vite.config.ts:42` (`manualChunks`) fixes lockfile drift with `0` build impact. |

---

## 10. Remaining Decisions Requiring Approval

1. **Unmounted / Test-Only `backend/src/` Modules (`6` files):** Approve `KEEP` vs `QUARANTINE CANDIDATE` for `companyRoutes.js`, `apiErrors.js`, `authorizationService.js`, `examPolicy.js`, `roleMatrix.js`, and `whatsappWindow.js`.
2. **Broken Challenger/UAT Imports (`examOperations.js`, `studentAccess.js`, `studentRoutes.js`, `examOperationsRoutes.js`, `examStore.js`):** Decide whether to restore/implement these modules, update the tests to target current `backend/src/` modules, or quarantine the broken suites.
3. **`15` One-Off `backend/scripts/` Files:** Confirm which migration/repair/seed/inspect scripts are still required for production ops runbooks vs safe to quarantine.
4. **`4` Inline-Simulation Tests + `test-access-requests.test.js` + `test-phonetic-composer.js`:** Approve rewriting the 4 inline tests against `backend/src/`, adding `try/finally` restoration to `test-access-requests.test.js`, and moving `test-phonetic-composer.js` to `frontend/tests/`.
5. **Phase 8 Execution Sign-Off:** Approve quarantining the `34` `QUARANTINE CANDIDATE` files, executing the `79` `ORGANIZE` moves (with `App.tsx:30`, `run-tests.js`, and importer updates), and pruning the `5` unused frontend packages + `vite.config.ts:42`.
