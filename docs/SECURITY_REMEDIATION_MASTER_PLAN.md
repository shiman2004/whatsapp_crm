# Royal Project — Security Remediation Master Plan

**Repository:** `D:\Royal Project\whatsapp_crm`  
**Branch:** `refactor/project-file-audit`  
**Scope:** Staged remediation of verified findings from the focused security audit of auth/sessions, `appointmentRoutes.js`, `legacyServer.js`, and webhook/WhatsApp handling.

## Stages

| Stage | Focus | Status |
|---|---|---|
| **Stage 1** | Webhook authentication (`verifyMetaSignature`) and session security (`authenticateRequest` fail-closed DB checks) | **COMPLETED** (see `docs/SECURITY_REMEDIATION_STAGE1.md`) |
| **Stage 2** | Tenant isolation and IDOR protection (`authorizationService.js`, `appointmentRoutes.js`, `settingsRoutes.js`, patient search) | **COMPLETED** (see `docs/SECURITY_REMEDIATION_STAGE2.md`) |
| **Stage 3** | Password/PIN exposure and staff authorization (`legacyServer.js` staff/admin endpoints, SSE payloads, `GET /api/coordinators`, session revocation on credential/status changes) | **COMPLETED** (see `docs/SECURITY_REMEDIATION_STAGE3.md`) |
| **Stage 4** | Uploads, webhook tokens, and phone matching (`/uploads/` path traversal & sandbox headers, hardcoded `hub.verify_token`, short-phone substring matching) | **COMPLETED** (see `docs/SECURITY_REMEDIATION_STAGE4.md`) |
| **Stage 5** | Medium-risk findings (`?token=` query auth, `secretHash.js` fallback key, invitation `Origin` header, CORS allowlist, media proxy host/size/timeout, webhook fan-out, FFmpeg timeouts, access-request validation) | **COMPLETED** (see `docs/SECURITY_REMEDIATION_STAGE5.md`) |
| **Stage 6** | Low-risk findings and full-stack verification (`moduleAccess` fail-open default, logging/error leaks, full backend/frontend/TypeScript/build verification) | **COMPLETED** (see `docs/SECURITY_REMEDIATION_STAGE6.md`) |

## Mandatory Operating Rules
- Execute one stage at a time; never start the next stage without explicit user approval.
- Verify every finding against actual source and execution paths before editing.
- Preserve existing API contracts, role definitions, and unrelated uncommitted work.
- Never expose `.env` secrets, reset or mutate production databases, or deploy automatically.
