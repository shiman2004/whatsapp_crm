# Security Remediation Report — Stage 5

**Date:** 2026-12-14  
**Stage:** Stage 5 — Medium-Risk Security Findings  
**Status:** COMPLETED (all Stage 5 items verified)

---

## 1. Executive Summary

All eight Stage 5 medium-risk items were investigated, confirmed, remediated, and verified with a dedicated Stage 5 regression suite plus the full 38-suite backend test run (`38/38` passing) against `localhost:5432/crm_test`:

1. **Query-string `?token=` Bearer auth removed (`legacyServer.js`):** Removed the `parsedUrl.query.token` fallback from `authenticateRequest()` while preserving `/api/events/ticket` for SSE. Updated `test-auth-security.js` (Section 3.6) to assert `401` on `?token=`.
2. **Encryption key & plaintext fallback removed (`secretHash.js`):** Imported `JWT_SECRET` from `runtimeConfig.js` (removing the hardcoded fallback cipher key) and removed the plaintext comparison fallback in `verifySecret()`. Updated `test-login-security.js` (Section 6.3) to assert plaintext rejection.
3. **Invitation `Origin` header spoofing blocked (`userManagementRoutes.js`):** `inviteUrlFor()` now only accepts `FRONTEND_URL` or local `localhost` / `127.0.0.1` / `[::1]` origins, never arbitrary `Origin` headers.
4. **CORS wildcard matching removed (`legacyServer.js`):** Removed `.endsWith('.onrender.com')` and `.endsWith('.vercel.app')` from `isAllowedOrigin()` and added `TRUSTED_ORIGINS` env support for exact configured origins.
5. **Media proxy host, redirect, size & timeout controls (`whatsappMedia.js`, `legacyServer.js`):** Restricted Meta media downloads and redirects to `https:` Meta domains (`facebook.com`, `fbcdn.net`, `fbsbx.com`, `whatsapp.net`, `whatsapp.com`), enforced `MAX_MEDIA_BYTES`, and added `15s` `AbortSignal.timeout`. Updated `test-inbound-media.js` mock URL to `lookaside.fbsbx.com`.
6. **Webhook fan-out bounded (`legacyServer.js`):** Bounded inbound webhook processing to 25 entries, 25 changes per entry, and 100 messages per change.
7. **FFmpeg timeout & input-size cap (`audioConverter.js`):** Added `30s` `timeout` with `killSignal: 'SIGKILL'` to `execFileAsync` and `execFileSync`, plus a `25 MB` input buffer cap.
8. **Access-request provisioning validation (`securityStore.js`):** Validated `targetCompany` (`RWC`/`CRAS`/`AHC`), `requestedRoleKey` (excluding `super_admin` and invalid roles), and `requestedPermissionKey` (rejecting unknown or immutable capabilities) in both `createAccessRequest()` and `reviewAccessRequest()`.

---

## 2. Commands Executed & Actual Test Results
1. `node scripts/run-tests.js test-stage5-medium-findings.test.js` — **PASS (2.6s)**
2. `node scripts/run-tests.js` — **PASS (38/38 suites passed)** on isolated `localhost:5432/crm_test`.

---

## 3. Safety Confirmation
No deployment occurred, no production database was modified, Stages 1–4 and unrelated uncommitted user changes were preserved, and no secrets, credentials, tokens, or personal data were exposed.
