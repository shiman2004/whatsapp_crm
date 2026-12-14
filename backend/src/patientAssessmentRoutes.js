import crypto from 'node:crypto';
import { getPrisma } from './db.js';
import { ClinicalStore } from './clinicalStore.js';
import { REQUESTED_SERVICES, findAssessmentProblems, buildVisitSummary } from './clinicalPolicy.js';
import {
  uploadPrivateAssessmentFile,
  deletePrivateAssessmentFile,
  createSignedAssessmentFileUrl,
  verifySignedPrivateFileParams,
  readPrivateFileFromDb,
} from './patientAssessmentStorage.js';

const INVITATION_TTL_HOURS = Number(process.env.PATIENT_INVITATION_TTL_HOURS || 48);
const SESSION_TTL_MINUTES = Number(process.env.PATIENT_SESSION_TTL_MINUTES || 30);
const SESSION_COOKIE_NAME = 'rw_pa_session';
const CSRF_COOKIE_NAME = 'rw_pa_csrf';

// In-memory rate limiter for phone verification attempts (per invitationId)
const phoneAttempts = new Map();

function sha256(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[^0-9]/g, '');
}

function buildPhoneVariants(phone) {
  const digits = normalizePhone(phone);
  if (!digits) return [];
  const no00 = digits.replace(/^00+/, '');
  const variants = new Set([digits, no00]);
  if (no00.startsWith('0')) {
    variants.add(no00.replace(/^0+/, ''));
  }
  const ccZeroMatch = no00.match(/^(\d{1,3})0(\d{7,})$/);
  if (ccZeroMatch) {
    variants.add(`${ccZeroMatch[1]}${ccZeroMatch[2]}`);
    variants.add(ccZeroMatch[2]);
  }
  const lkMatch = no00.match(/^940?(\d{9})$/);
  if (lkMatch) {
    variants.add(`94${lkMatch[1]}`);
    variants.add(lkMatch[1]);
    variants.add(`0${lkMatch[1]}`);
  }
  return Array.from(variants).filter((v) => v.length >= 7);
}

function phonesMatch(registered, entered) {
  const varsA = buildPhoneVariants(registered);
  const varsB = buildPhoneVariants(entered);
  if (!varsA.length || !varsB.length) return false;
  for (const a of varsA) {
    for (const b of varsB) {
      if (a === b) return true;
      if (a.length >= 9 && b.length >= 9 && (a.endsWith(b) || b.endsWith(a))) {
        return true;
      }
    }
  }
  return false;
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const err = new Error('Request body too large.');
      err.status = 413;
      err.code = 'BODY_TOO_LARGE';
      throw err;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    const parsed = JSON.parse(text || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    const err = new Error('Invalid JSON payload.');
    err.status = 400;
    err.code = 'INVALID_JSON';
    throw err;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    map[key] = val;
  }
  return map;
}

function buildCookieHeader(name, value, maxAgeSeconds, httpOnly = true) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    isProd ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (httpOnly) parts.push('HttpOnly');
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

async function logAudit(prisma, { actorId = null, invitationId = null, submissionId = null, action, outcome = 'SUCCESS', metadata = {} }) {
  try {
    await prisma.patientAssessmentAudit.create({
      data: {
        id: crypto.randomUUID(),
        actorId,
        invitationId,
        submissionId,
        action,
        outcome,
        metadata,
      },
    });
  } catch {
    // Audit logging must not crash the request, but never log secrets
  }
}

async function getValidPatientSession(req, prisma) {
  const headerSession = String(req.headers['x-patient-session'] || '').trim();
  const cookies = parseCookies(req);
  const rawSession = headerSession || cookies[SESSION_COOKIE_NAME];
  if (!rawSession) return null;
  const sessionHash = sha256(rawSession);
  const session = await prisma.patientAssessmentSession.findUnique({
    where: { sessionTokenHash: sessionHash },
    include: { invitation: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (!session.invitation || session.invitation.revokedAt || session.invitation.expiresAt < new Date()) return null;
  return session;
}

function assertCsrf(req) {
  if (req.headers['x-patient-session']) {
    return;
  }
  const cookies = parseCookies(req);
  const cookieCsrf = cookies[CSRF_COOKIE_NAME];
  const headerCsrf = req.headers['x-csrf-token'];
  if (!cookieCsrf || !headerCsrf || cookieCsrf !== headerCsrf) {
    const err = new Error('CSRF validation failed.');
    err.status = 403;
    err.code = 'CSRF_FAILED';
    throw err;
  }
}

function isAuthorizedStaff(user) {
  return Boolean(
    user?.id &&
    user.active !== false &&
    String(user.role || '').toLowerCase() === 'super_admin'
  );
}

function toPatientStatus(invitationStatus, reviewStatus) {
  if (invitationStatus === 'REVOKED') return 'Revoked';
  if (invitationStatus === 'EXPIRED') return 'Expired';
  if (invitationStatus === 'SUBMITTED') {
    if (reviewStatus === 'CONTACTED' || reviewStatus === 'CONSULTATION_SCHEDULED') return 'Coordinator Will Contact You';
    if (reviewStatus === 'UNDER_CLINICAL_REVIEW' || reviewStatus === 'PENDING_COORDINATOR_REVIEW') return 'Under Review';
    return 'Submitted';
  }
  if (invitationStatus === 'VERIFIED' || invitationStatus === 'IN_PROGRESS') return 'In Progress';
  return 'Verification Required';
}

export async function handlePatientAssessmentRoutes(req, res, pathname, authUser) {
  const isPublic = pathname.startsWith('/api/patient-assessment');
  const isInternal = pathname.startsWith('/api/clinical/patient-invitations') || pathname.startsWith('/api/clinical/patient-submissions');
  if (!isPublic && !isInternal) return false;

  const prisma = getPrisma();
  if (!prisma) {
    sendJson(res, 503, { success: false, error: 'Database unavailable.' });
    return true;
  }

  try {
    // =========================================================================
    // PUBLIC PATIENT PORTAL ROUTES
    // =========================================================================
    if (pathname === '/api/patient-assessment/invitations/validate' && req.method === 'POST') {
      const body = await readJsonBody(req, 16384);
      const token = String(body.token || '').trim();
      if (!token) {
        sendJson(res, 400, { success: false, error: 'Invalid or expired assessment link.' });
        return true;
      }
      const invitation = await prisma.patientAssessmentInvitation.findUnique({
        where: { tokenHash: sha256(token) },
        include: { submission: { select: { reviewStatus: true, submittedAt: true } } },
      });
      if (!invitation || invitation.revokedAt || invitation.status === 'REVOKED') {
        sendJson(res, 404, { success: false, error: 'This assessment link is invalid or has been revoked.' });
        return true;
      }
      if (invitation.expiresAt < new Date() || invitation.status === 'EXPIRED') {
        sendJson(res, 410, { success: false, error: 'This assessment link has expired.' });
        return true;
      }
      if (invitation.status === 'SUBMITTED') {
        sendJson(res, 200, {
          success: true,
          data: {
            status: 'SUBMITTED',
            patientStatus: toPatientStatus('SUBMITTED', invitation.submission?.reviewStatus),
            submittedAt: invitation.submittedAt,
          },
        });
        return true;
      }
      sendJson(res, 200, {
        success: true,
        data: {
          status: invitation.status,
          patientStatus: toPatientStatus(invitation.status),
          expiresAt: invitation.expiresAt,
        },
      });
      return true;
    }

    if (pathname === '/api/patient-assessment/verify-phone' && req.method === 'POST') {
      const body = await readJsonBody(req, 16384);
      const token = String(body.token || '').trim();
      const phone = String(body.phone || '').trim();
      if (!token || !phone) {
        sendJson(res, 400, { success: false, error: 'Token and registered phone number are required.' });
        return true;
      }

      const invitation = await prisma.patientAssessmentInvitation.findUnique({
        where: { tokenHash: sha256(token) },
      });
      if (!invitation || invitation.revokedAt || invitation.status === 'REVOKED' || invitation.expiresAt < new Date()) {
        sendJson(res, 404, { success: false, error: 'This assessment link is invalid or expired.' });
        return true;
      }
      if (invitation.status === 'SUBMITTED') {
        sendJson(res, 409, { success: false, error: 'This assessment has already been submitted.' });
        return true;
      }

      const attemptState = phoneAttempts.get(invitation.id) || { count: 0, lockedUntil: 0 };
      if (attemptState.lockedUntil > Date.now()) {
        await logAudit(prisma, { invitationId: invitation.id, action: 'patient.verify_phone', outcome: 'LOCKED' });
        sendJson(res, 429, { success: false, error: 'Too many verification attempts. Please try again later.' });
        return true;
      }

      if (!phonesMatch(invitation.registeredPhone, phone)) {
        attemptState.count += 1;
        if (attemptState.count >= 5) {
          attemptState.lockedUntil = Date.now() + 15 * 60 * 1000;
        }
        phoneAttempts.set(invitation.id, attemptState);
        await logAudit(prisma, { invitationId: invitation.id, action: 'patient.verify_phone', outcome: 'FAILED' });
        sendJson(res, 401, { success: false, error: 'The phone number does not match our records.' });
        return true;
      }

      phoneAttempts.delete(invitation.id);

      const rawSessionToken = crypto.randomBytes(32).toString('base64url');
      const csrfToken = crypto.randomBytes(24).toString('base64url');
      const sessionExpiresAt = new Date(Date.now() + SESSION_TTL_MINUTES * 60 * 1000);

      await prisma.$transaction(async (tx) => {
        await tx.patientAssessmentSession.create({
          data: {
            id: crypto.randomUUID(),
            invitationId: invitation.id,
            sessionTokenHash: sha256(rawSessionToken),
            expiresAt: sessionExpiresAt,
          },
        });
        await tx.patientAssessmentInvitation.update({
          where: { id: invitation.id },
          data: {
            verifiedAt: invitation.verifiedAt || new Date(),
            status: invitation.status === 'CREATED' || invitation.status === 'SENT' ? 'VERIFIED' : invitation.status,
          },
        });
      });

      await logAudit(prisma, { invitationId: invitation.id, action: 'patient.session.created', outcome: 'SUCCESS' });

      const maxAge = SESSION_TTL_MINUTES * 60;
      sendJson(
        res,
        200,
        { success: true, data: { verified: true, csrfToken, sessionToken: rawSessionToken, expiresAt: sessionExpiresAt } },
        {
          'Set-Cookie': [
            buildCookieHeader(SESSION_COOKIE_NAME, rawSessionToken, maxAge, true),
            buildCookieHeader(CSRF_COOKIE_NAME, csrfToken, maxAge, false),
          ],
        }
      );
      return true;
    }

    if (pathname === '/api/patient-assessment/portal' && req.method === 'GET') {
      const session = await getValidPatientSession(req, prisma);
      if (!session) {
        sendJson(res, 401, { success: false, error: 'Verification required.' });
        return true;
      }
      const files = await prisma.patientAssessmentFile.findMany({
        where: { invitationId: session.invitationId },
        select: { id: true, originalFilename: true, detectedMimeType: true, fileSize: true, uploadedAt: true },
        orderBy: { uploadedAt: 'asc' },
      });
      sendJson(res, 200, {
        success: true,
        data: {
          patientName: session.invitation.patientName,
          registeredPhone: session.invitation.registeredPhone,
          branch: session.invitation.branch || 'Colombo',
          status: session.invitation.status,
          services: REQUESTED_SERVICES,
          files,
        },
      });
      return true;
    }

    if (pathname === '/api/patient-assessment/private-file' && req.method === 'GET') {
      const privateFileUrl = new URL(req.url || '/', 'http://localhost');
      const key = String(privateFileUrl.searchParams.get('key') || '');
      const exp = String(privateFileUrl.searchParams.get('exp') || '');
      const sig = String(privateFileUrl.searchParams.get('sig') || '');
      if (!verifySignedPrivateFileParams(key, exp, sig)) {
        sendJson(res, 403, { success: false, error: 'Invalid or expired file link.' });
        return true;
      }
      const record = await readPrivateFileFromDb(key, prisma);
      if (!record) {
        sendJson(res, 404, { success: false, error: 'File not found.' });
        return true;
      }
      res.writeHead(200, {
        'Content-Type': record.mimeType,
        'Content-Length': record.buffer.length,
        'Content-Disposition': 'inline',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      });
      res.end(record.buffer);
      return true;
    }

    if (pathname === '/api/patient-assessment/files' && req.method === 'POST') {
      const session = await getValidPatientSession(req, prisma);
      if (!session) {
        sendJson(res, 401, { success: false, error: 'Verification required.' });
        return true;
      }
      assertCsrf(req);
      if (session.invitation.status === 'SUBMITTED') {
        sendJson(res, 409, { success: false, error: 'Assessment already submitted.' });
        return true;
      }

      const existingCount = await prisma.patientAssessmentFile.count({
        where: { invitationId: session.invitationId },
      });
      if (existingCount >= 10) {
        sendJson(res, 400, { success: false, error: 'Maximum of 10 files allowed per assessment.' });
        return true;
      }

      const body = await readJsonBody(req, 15 * 1024 * 1024);
      const fileName = String(body.fileName || 'document');
      const base64Data = String(body.contentBase64 || '');
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(cleanBase64, 'base64');

      const uploaded = await uploadPrivateAssessmentFile(session.invitationId, fileName, buffer, prisma);
      const record = await prisma.patientAssessmentFile.create({
        data: {
          id: crypto.randomUUID(),
          invitationId: session.invitationId,
          storageObjectKey: uploaded.storageObjectKey,
          originalFilename: uploaded.originalFilename,
          detectedMimeType: uploaded.detectedMimeType,
          fileSize: uploaded.fileSize,
        },
        select: { id: true, originalFilename: true, detectedMimeType: true, fileSize: true, uploadedAt: true },
      });

      await logAudit(prisma, {
        invitationId: session.invitationId,
        action: 'patient.file.uploaded',
        outcome: 'SUCCESS',
        metadata: { fileId: record.id, mimeType: record.detectedMimeType, fileSize: record.fileSize },
      });

      sendJson(res, 201, { success: true, data: record });
      return true;
    }

    if (/^\/api\/patient-assessment\/files\/[a-zA-Z0-9-]+$/.test(pathname) && req.method === 'DELETE') {
      const session = await getValidPatientSession(req, prisma);
      if (!session) {
        sendJson(res, 401, { success: false, error: 'Verification required.' });
        return true;
      }
      assertCsrf(req);
      const fileId = pathname.split('/').pop();
      const file = await prisma.patientAssessmentFile.findUnique({ where: { id: fileId } });
      if (!file || file.invitationId !== session.invitationId) {
        sendJson(res, 404, { success: false, error: 'File not found.' });
        return true;
      }
      await deletePrivateAssessmentFile(file.storageObjectKey, prisma);
      await prisma.patientAssessmentFile.delete({ where: { id: fileId } });
      sendJson(res, 200, { success: true });
      return true;
    }

    if (pathname === '/api/patient-assessment/submit' && req.method === 'POST') {
      const session = await getValidPatientSession(req, prisma);
      if (!session) {
        sendJson(res, 401, { success: false, error: 'Verification required.' });
        return true;
      }
      assertCsrf(req);
      if (session.invitation.status === 'SUBMITTED') {
        sendJson(res, 409, { success: false, error: 'This assessment has already been submitted.' });
        return true;
      }

      const body = await readJsonBody(req, 500000);
      if (!body.consent?.accepted) {
        sendJson(res, 400, { success: false, error: 'Informed consent must be accepted before submitting.' });
        return true;
      }

      const patientName = String(body.patientName || session.invitation.patientName).trim().slice(0, 255);
      const email = body.email ? String(body.email).trim().toLowerCase().slice(0, 255) : null;
      const dateOfBirth = body.dateOfBirth ? String(body.dateOfBirth).trim().slice(0, 30) : null;
      const age = body.age !== undefined && body.age !== '' && body.age !== null ? Number(body.age) : null;
      const sex = body.sex ? String(body.sex).trim().slice(0, 40) : null;
      const address = body.address ? String(body.address).trim().slice(0, 1000) : null;
      const branch = String(body.branch || session.invitation.branch || 'Colombo').trim().slice(0, 80);
      const requestedServices = Array.isArray(body.requestedServices) ? body.requestedServices.slice(0, 20).map(String) : [];
      const concerns = body.concerns ? String(body.concerns).trim().slice(0, 3000) : null;
      const medicalHistory = body.medicalHistory && typeof body.medicalHistory === 'object' ? body.medicalHistory : {};
      const currentMedications = Array.isArray(body.currentMedications) ? body.currentMedications.slice(0, 50) : [];
      const allergies = Array.isArray(body.allergies) ? body.allergies.slice(0, 50) : [];
      const consent = {
        accepted: true,
        acceptedAt: new Date().toISOString(),
        version: '1.0',
      };

      const submissionId = crypto.randomUUID();
      const clinicalRecordId = crypto.randomUUID();

      await prisma.$transaction(async (tx) => {
        // 1. Create submission
        await tx.patientAssessmentSubmission.create({
          data: {
            id: submissionId,
            invitationId: session.invitationId,
            clinicalRecordId,
            patientName,
            contactNumber: session.invitation.registeredPhone,
            email,
            dateOfBirth,
            age: Number.isFinite(age) ? age : null,
            sex,
            address,
            branch,
            requestedServices,
            concerns,
            medicalHistory,
            currentMedications,
            allergies,
            consent,
            reviewStatus: 'SUBMITTED_BY_PATIENT',
          },
        });

        // 2. Link uploaded files
        await tx.patientAssessmentFile.updateMany({
          where: { invitationId: session.invitationId },
          data: { submissionId },
        });

        // 3. Mark invitation SUBMITTED & revoke active sessions
        await tx.patientAssessmentInvitation.update({
          where: { id: session.invitationId },
          data: { status: 'SUBMITTED', submittedAt: new Date() },
        });
        await tx.patientAssessmentSession.updateMany({
          where: { invitationId: session.invitationId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      });

      // 4. Transactionally create linked clinical_ops_records entry for existing nurse/doctor workflow
      const clinicalStore = new ClinicalStore(prisma);
      await clinicalStore.transaction(async (tx) => {
        const nowIso = new Date().toISOString();
        const clinicalRecord = {
          id: clinicalRecordId,
          assessmentNumber: 'RWC-P-' + nowIso.slice(0, 10).replaceAll('-', '') + '-' + crypto.randomUUID().slice(0, 6).toUpperCase(),
          kind: 'assessment',
          source: 'patient_portal',
          patientSubmissionId: submissionId,
          ownerId: session.invitation.createdBy,
          createdBy: session.invitation.createdBy,
          status: 'DRAFT',
          createdAt: nowIso,
          updatedAt: nowIso,
          patientName,
          contactNumber: session.invitation.registeredPhone,
          email: email || '',
          dateOfBirth: dateOfBirth || '',
          age: Number.isFinite(age) ? age : null,
          sex: sex || '',
          visitType: 'consultation',
          requestedServices,
          branch,
          concern: concerns || '',
          medicalHistory,
          medications: currentMedications,
          allergies,
          consent,
          visitSummary: buildVisitSummary(sex || '', requestedServices, 'consultation'),
          problems: findAssessmentProblems({
            patientName,
            contactNumber: session.invitation.registeredPhone,
            requestedServices,
            branch,
            concern: concerns || '',
            consent,
          }),
          statusHistory: [{ status: 'DRAFT', at: nowIso, by: 'patient_portal', byName: patientName }],
          doctorAssessment: null,
          reportDraft: null,
          approval: null,
        };
        await tx.put('assessment', clinicalRecordId, clinicalRecord);
      });

      await logAudit(prisma, {
        invitationId: session.invitationId,
        submissionId,
        action: 'patient.assessment.submitted',
        outcome: 'SUCCESS',
      });

      sendJson(
        res,
        201,
        {
          success: true,
          data: {
            submissionId,
            patientStatus: 'Under Review',
            message: 'Your assessment has been submitted and is Under Review.',
          },
        },
        {
          'Set-Cookie': [
            buildCookieHeader(SESSION_COOKIE_NAME, '', 0, true),
            buildCookieHeader(CSRF_COOKIE_NAME, '', 0, false),
          ],
        }
      );
      return true;
    }

    // =========================================================================
    // INTERNAL CRM ROUTES (Staff Authenticated)
    // =========================================================================
    if (!isAuthorizedStaff(authUser)) {
      sendJson(res, 403, { success: false, error: 'Super Admin access required to manage Patient Portals.' });
      return true;
    }

    if (pathname === '/api/clinical/patient-clients/search' && req.method === 'GET') {
      const q = String(urlObj.searchParams.get('q') || '').trim().slice(0, 100);
      const limit = Math.min(30, Math.max(1, Number(urlObj.searchParams.get('limit') || 15)));
      if (!q) {
        sendJson(res, 200, { success: true, data: [] });
        return true;
      }

      const digits = normalizePhone(q);
      const phoneVariants = new Set();
      if (digits.length >= 2) {
        phoneVariants.add(digits);
        if (digits.startsWith('94') && digits.length > 2) {
          phoneVariants.add(digits.slice(2));
          phoneVariants.add(`0${digits.slice(2)}`);
        } else if (digits.startsWith('0') && digits.length > 1) {
          phoneVariants.add(digits.slice(1));
          phoneVariants.add(`94${digits.slice(1)}`);
        }
      }

      const orConditions = [
        { displayName: { contains: q, mode: 'insensitive' } },
        { whatsappNumber: { contains: q, mode: 'insensitive' } },
        { phoneNumber: { contains: q, mode: 'insensitive' } },
      ];
      for (const variant of phoneVariants) {
        orConditions.push({ whatsappNumber: { contains: variant } });
        orConditions.push({ phoneNumber: { contains: variant } });
      }

      const customers = await prisma.customer.findMany({
        where: { OR: orConditions },
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          leads: {
            orderBy: { updatedAt: 'desc' },
            take: 1,
            select: {
              id: true,
              company: true,
              stage: true,
              source: true,
              assignedTo: true,
            },
          },
        },
      });

      const results = customers.map((c) => {
        const latestLead = c.leads?.[0] || null;
        const sourceLabel = c.whatsappId || latestLead?.source === 'whatsapp'
          ? 'WhatsApp Contact'
          : latestLead
            ? 'CRM Lead'
            : 'CRM Customer';
        return {
          customerId: c.id,
          leadId: latestLead?.id || null,
          displayName: c.displayName,
          whatsappNumber: c.whatsappNumber,
          phoneNumber: c.phoneNumber || c.whatsappNumber,
          company: latestLead?.company || 'RWC',
          source: sourceLabel,
        };
      });

      sendJson(res, 200, { success: true, data: results });
      return true;
    }

    if (pathname === '/api/clinical/patient-invitations' && req.method === 'POST') {
      const body = await readJsonBody(req, 32768);
      let patientName = String(body.patientName || '').trim().slice(0, 255);
      let registeredPhone = String(body.registeredPhone || '').trim().slice(0, 50);
      const branch = String(body.branch || 'Colombo').trim().slice(0, 80);
      const customerId = body.customerId ? String(body.customerId).trim().slice(0, 50) : null;

      if (customerId) {
        const customer = await prisma.customer.findUnique({ where: { id: customerId } });
        if (!customer) {
          sendJson(res, 404, { success: false, error: 'Selected CRM client was not found.' });
          return true;
        }
        if (!patientName) patientName = customer.displayName;
        // Trust the stored customer WhatsApp number if none provided or if it matches
        if (!registeredPhone) {
          registeredPhone = customer.whatsappNumber;
        }
      }

      if (!patientName || !registeredPhone) {
        sendJson(res, 400, { success: false, error: 'Patient name and registered phone number are required.' });
        return true;
      }

      const rawToken = crypto.randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
      const publicBaseUrl = (
        process.env.PUBLIC_APP_URL ||
        process.env.FRONTEND_URL ||
        process.env.APP_URL ||
        req.headers.origin ||
        ''
      ).replace(/\/+$/, '');
      const invitationUrl = publicBaseUrl
        ? `${publicBaseUrl}/patient-assessment/${rawToken}`
        : `/patient-assessment/${rawToken}`;

      const invitation = await prisma.patientAssessmentInvitation.create({
        data: {
          id: crypto.randomUUID(),
          tokenHash: sha256(rawToken),
          customerId,
          patientName,
          registeredPhone,
          branch,
          createdBy: authUser.id,
          expiresAt,
          status: 'CREATED',
        },
      });

      await logAudit(prisma, {
        actorId: authUser.id,
        invitationId: invitation.id,
        action: 'staff.invitation.created',
        outcome: 'SUCCESS',
      });

      sendJson(res, 201, {
        success: true,
        data: {
          id: invitation.id,
          patientName: invitation.patientName,
          registeredPhone: invitation.registeredPhone,
          branch: invitation.branch,
          status: invitation.status,
          expiresAt: invitation.expiresAt,
          rawToken,
          invitationUrl,
        },
      });
      return true;
    }

    if (pathname === '/api/clinical/patient-invitations' && req.method === 'GET') {
      const invitations = await prisma.patientAssessmentInvitation.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          patientName: true,
          registeredPhone: true,
          branch: true,
          status: true,
          expiresAt: true,
          verifiedAt: true,
          submittedAt: true,
          revokedAt: true,
          createdAt: true,
        },
      });
      sendJson(res, 200, { success: true, data: invitations });
      return true;
    }

    if (/^\/api\/clinical\/patient-invitations\/[a-zA-Z0-9-]+\/revoke$/.test(pathname) && req.method === 'POST') {
      const id = pathname.split('/')[4];
      await prisma.patientAssessmentInvitation.update({
        where: { id },
        data: { status: 'REVOKED', revokedAt: new Date() },
      });
      await prisma.patientAssessmentSession.updateMany({
        where: { invitationId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await logAudit(prisma, { actorId: authUser.id, invitationId: id, action: 'staff.invitation.revoked', outcome: 'SUCCESS' });
      sendJson(res, 200, { success: true });
      return true;
    }

    if (/^\/api\/clinical\/patient-invitations\/[a-zA-Z0-9-]+\/resend$/.test(pathname) && req.method === 'POST') {
      const id = pathname.split('/')[4];
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
      const updated = await prisma.patientAssessmentInvitation.update({
        where: { id },
        data: {
          tokenHash: sha256(rawToken),
          expiresAt,
          revokedAt: null,
          status: 'SENT',
        },
      });
      await logAudit(prisma, { actorId: authUser.id, invitationId: id, action: 'staff.invitation.resent', outcome: 'SUCCESS' });
      sendJson(res, 200, { success: true, data: { id: updated.id, expiresAt: updated.expiresAt, rawToken } });
      return true;
    }

    if (/^\/api\/clinical\/patient-invitations\/[a-zA-Z0-9-]+\/send-whatsapp$/.test(pathname) && req.method === 'POST') {
      const id = pathname.split('/')[4];
      const body = await readJsonBody(req, 8192);
      const invitationUrl = String(body.url || '').trim();

      const invitation = await prisma.patientAssessmentInvitation.findUnique({ where: { id } });
      if (!invitation) {
        sendJson(res, 404, { success: false, error: 'Invitation not found.' });
        return true;
      }
      if (invitation.revokedAt || invitation.status === 'REVOKED' || invitation.status === 'SUBMITTED') {
        sendJson(res, 409, { success: false, error: 'Cannot send an invitation that is revoked or already submitted.' });
        return true;
      }
      if (!invitationUrl) {
        sendJson(res, 400, { success: false, error: 'Invitation URL is required.' });
        return true;
      }

      const accessToken = process.env.WHATSAPP_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN;
      const phoneId = process.env.RWC_PHONE_NUMBER_ID || process.env.WHATSAPP_PHONE_NUMBER_ID || process.env.META_PHONE_NUMBER_ID;
      if (!accessToken || !phoneId) {
        sendJson(res, 503, { success: false, error: 'WhatsApp Cloud API is not configured on this server.' });
        return true;
      }

      const toDigits = normalizePhone(invitation.registeredPhone);
      const messageText = `Hello ${invitation.patientName}, please complete your secure Royal Wellness patient assessment using this link: ${invitationUrl}`;

      const metaRes = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toDigits,
          type: 'text',
          text: { body: messageText },
        }),
      });
      const metaData = await metaRes.json().catch(() => ({}));
      if (!metaRes.ok) {
        await logAudit(prisma, {
          actorId: authUser.id,
          invitationId: id,
          action: 'staff.invitation.whatsapp_send',
          outcome: 'FAILED',
          metadata: { status: metaRes.status, error: metaData?.error?.message || 'Meta API error' },
        });
        sendJson(res, 502, {
          success: false,
          error: metaData?.error?.message || `WhatsApp API error (${metaRes.status}).`,
        });
        return true;
      }

      const waMessageId = metaData?.messages?.[0]?.id || null;
      if (invitation.status === 'CREATED') {
        await prisma.patientAssessmentInvitation.update({
          where: { id },
          data: { status: 'SENT' },
        });
      }

      const customer = invitation.customerId
        ? await prisma.customer.findUnique({ where: { id: invitation.customerId } })
        : await prisma.customer.findFirst({
            where: {
              OR: [
                { whatsappNumber: { contains: toDigits.slice(-9) } },
                { phoneNumber: { contains: toDigits.slice(-9) } },
              ],
            },
          });

      const lead = customer
        ? await prisma.lead.findFirst({
            where: { customerId: customer.id },
            orderBy: { updatedAt: 'desc' },
          })
        : null;

      if (lead) {
        await prisma.message.create({
          data: {
            id: crypto.randomUUID(),
            leadId: lead.id,
            customerId: customer.id,
            direction: 'outbound',
            senderType: 'coordinator',
            senderId: authUser.id,
            senderName: authUser.fullName || 'Coordinator',
            content: messageText,
            waMessageId,
            status: 'sent',
            sentAt: new Date(),
          },
        });
      }

      await logAudit(prisma, {
        actorId: authUser.id,
        invitationId: id,
        action: 'staff.invitation.whatsapp_send',
        outcome: 'SUCCESS',
      });

      sendJson(res, 200, {
        success: true,
        data: { waMessageId, leadId: lead?.id || null },
      });
      return true;
    }

    if (pathname === '/api/clinical/patient-submissions' && req.method === 'GET') {
      const submissions = await prisma.patientAssessmentSubmission.findMany({
        orderBy: { submittedAt: 'desc' },
        take: 100,
        include: {
          files: { select: { id: true, originalFilename: true, detectedMimeType: true, fileSize: true, uploadedAt: true } },
        },
      });
      sendJson(res, 200, { success: true, data: submissions });
      return true;
    }

    if (/^\/api\/clinical\/patient-submissions\/[a-zA-Z0-9-]+$/.test(pathname) && req.method === 'GET') {
      const id = pathname.split('/').pop();
      const submission = await prisma.patientAssessmentSubmission.findUnique({
        where: { id },
        include: {
          files: { select: { id: true, originalFilename: true, detectedMimeType: true, fileSize: true, uploadedAt: true } },
        },
      });
      if (!submission) {
        sendJson(res, 404, { success: false, error: 'Submission not found.' });
        return true;
      }
      await logAudit(prisma, { actorId: authUser.id, submissionId: id, action: 'staff.submission.viewed', outcome: 'SUCCESS' });
      sendJson(res, 200, { success: true, data: submission });
      return true;
    }

    if (/^\/api\/clinical\/patient-submissions\/[a-zA-Z0-9-]+\/status$/.test(pathname) && req.method === 'PATCH') {
      const id = pathname.split('/')[4];
      const body = await readJsonBody(req, 32768);
      const existing = await prisma.patientAssessmentSubmission.findUnique({ where: { id } });
      if (!existing) {
        sendJson(res, 404, { success: false, error: 'Submission not found.' });
        return true;
      }
      const notes = Array.isArray(existing.internalNotes) ? [...existing.internalNotes] : [];
      if (body.note && String(body.note).trim()) {
        notes.push({
          id: crypto.randomUUID(),
          text: String(body.note).trim().slice(0, 2000),
          by: authUser.id,
          byName: authUser.fullName || authUser.email,
          at: new Date().toISOString(),
        });
      }
      const updated = await prisma.patientAssessmentSubmission.update({
        where: { id },
        data: {
          reviewStatus: body.reviewStatus ? String(body.reviewStatus) : existing.reviewStatus,
          assignedCoordinator: body.assignedCoordinator !== undefined ? body.assignedCoordinator : existing.assignedCoordinator,
          internalNotes: notes,
        },
      });
      await logAudit(prisma, {
        actorId: authUser.id,
        submissionId: id,
        action: 'staff.submission.updated',
        outcome: 'SUCCESS',
        metadata: { reviewStatus: updated.reviewStatus },
      });
      sendJson(res, 200, { success: true, data: updated });
      return true;
    }

    if (/^\/api\/clinical\/patient-submissions\/[a-zA-Z0-9-]+\/files\/[a-zA-Z0-9-]+$/.test(pathname) && req.method === 'GET') {
      const parts = pathname.split('/');
      const submissionId = parts[4];
      const fileId = parts[6];
      const file = await prisma.patientAssessmentFile.findUnique({ where: { id: fileId } });
      if (!file || file.submissionId !== submissionId) {
        sendJson(res, 404, { success: false, error: 'File not found.' });
        return true;
      }
      const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
      const baseUrl = `${proto}://${host}`;
      const signedUrl = await createSignedAssessmentFileUrl(file.storageObjectKey, 120, { prisma, baseUrl });
      await logAudit(prisma, {
        actorId: authUser.id,
        submissionId,
        action: 'staff.file.accessed',
        outcome: 'SUCCESS',
        metadata: { fileId },
      });
      sendJson(res, 200, { success: true, data: { signedUrl, filename: file.originalFilename, mimeType: file.detectedMimeType } });
      return true;
    }

    sendJson(res, 404, { success: false, error: 'Endpoint not found.' });
    return true;
  } catch (err) {
    const status = err.status || 500;
    sendJson(res, status, { success: false, error: err.message || 'Internal server error.', code: err.code });
    return true;
  }
}
