import url from 'url';
import crypto from 'crypto';
import { getPrisma, getDbStatus } from './db.js';
import { validateAppointmentSlot } from './conflictEngine.js';
import { sendAppointmentNotification } from './whatsappNotifier.js';

const COLOMBO_TZ = 'Asia/Colombo';
const COLOMBO_OFFSET = '+05:30';

// Simple in-memory rate limiter for public booking endpoints
const rateLimitBuckets = new Map();
function checkRateLimit(ip, maxRequests = 30, windowMs = 60_000) {
  const now = Date.now();
  const key = ip || 'unknown';
  const entry = rateLimitBuckets.get(key) || { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  rateLimitBuckets.set(key, entry);
  return entry.count <= maxRequests;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function normalizePhone(raw) {
  if (!raw) return '';
  let digits = String(raw).replace(/[^\d+]/g, '');
  if (digits.startsWith('00')) digits = '+' + digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) {
    digits = '+94' + digits.slice(1);
  } else if (digits.startsWith('94') && digits.length === 11) {
    digits = '+' + digits;
  } else if (!digits.startsWith('+') && digits.length === 9) {
    digits = '+94' + digits;
  }
  return digits;
}

function getColomboTodayStr() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: COLOMBO_TZ }).format(new Date());
}

function parseTimeToMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToHHMM(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function buildColomboDate(dateStr, hhmm) {
  return new Date(`${dateStr}T${hhmm}:00${COLOMBO_OFFSET}`);
}

const DEFAULT_SETTINGS = {
  id: 'default',
  workspaceId: 'default',
  workingDays: [1, 2, 3, 4, 5, 6, 0],
  startTime: '16:30',
  endTime: '18:30',
  slotDurationMinutes: 20,
  maxCapacityPerSlot: 1,
  timezone: COLOMBO_TZ,
  autoConfirm: false,
  pendingExpiryMinutes: 30,
  reminderMinutesBefore: 60,
  defaultBranchId: null,
  defaultDoctorId: null,
  defaultTreatmentId: null,
  sessions: null,
};

async function getOrCreateSettings(prisma, workspaceId = 'default') {
  if (!prisma || !getDbStatus()) {
    return { ...DEFAULT_SETTINGS, workspaceId };
  }
  let setting = await prisma.onlineConsultationSetting.findUnique({ where: { workspaceId } });
  if (!setting) {
    setting = await prisma.onlineConsultationSetting.create({
      data: {
        id: workspaceId === 'default' ? 'default' : `oc-${workspaceId}`,
        workspaceId,
        workingDays: DEFAULT_SETTINGS.workingDays,
        startTime: DEFAULT_SETTINGS.startTime,
        endTime: DEFAULT_SETTINGS.endTime,
        slotDurationMinutes: DEFAULT_SETTINGS.slotDurationMinutes,
        maxCapacityPerSlot: DEFAULT_SETTINGS.maxCapacityPerSlot,
        timezone: DEFAULT_SETTINGS.timezone,
        autoConfirm: DEFAULT_SETTINGS.autoConfirm,
        pendingExpiryMinutes: DEFAULT_SETTINGS.pendingExpiryMinutes,
        reminderMinutesBefore: DEFAULT_SETTINGS.reminderMinutesBefore,
      },
    });
  }
  return setting;
}

async function resolveDefaultEntities(prisma, settings) {
  let branchId = settings.defaultBranchId;
  let doctorId = settings.defaultDoctorId;
  let treatmentId = settings.defaultTreatmentId;

  if (!branchId) {
    const branch = await prisma.branch.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });
    branchId = branch?.id || null;
  }
  if (!doctorId) {
    const doctor = await prisma.doctor.findFirst({ orderBy: { createdAt: 'asc' } });
    doctorId = doctor?.id || null;
  }
  if (!treatmentId) {
    const treatment = await prisma.treatment.findFirst({ where: { active: true }, orderBy: { createdAt: 'asc' } });
    treatmentId = treatment?.id || null;
  }
  return { branchId, doctorId, treatmentId };
}

function generateSlotsForDate(dateStr, settings, exceptions = []) {
  const blockedDate = exceptions.find((e) => e.type === 'blocked_date' || e.type === 'holiday');
  if (blockedDate) return [];

  const dayOfWeek = new Date(`${dateStr}T12:00:00${COLOMBO_OFFSET}`).getUTCDay();
  const workingDays = Array.isArray(settings.workingDays) ? settings.workingDays : DEFAULT_SETTINGS.workingDays;
  const specialHours = exceptions.find((e) => e.type === 'special_hours');

  if (!specialHours && !workingDays.includes(dayOfWeek)) {
    return [];
  }

  const sessions = [];
  if (specialHours && specialHours.startTime && specialHours.endTime) {
    sessions.push({ startTime: specialHours.startTime, endTime: specialHours.endTime });
  } else if (Array.isArray(settings.sessions) && settings.sessions.length > 0) {
    sessions.push(...settings.sessions);
  } else {
    sessions.push({ startTime: settings.startTime || '16:30', endTime: settings.endTime || '18:30' });
  }

  for (const ex of exceptions) {
    if (ex.type === 'extra_session' && ex.startTime && ex.endTime) {
      sessions.push({ startTime: ex.startTime, endTime: ex.endTime });
    }
  }

  const duration = Math.max(5, Number(settings.slotDurationMinutes) || 20);
  const blockedPeriods = exceptions.filter((e) => e.type === 'blocked_period' && e.startTime && e.endTime);

  const slots = [];
  for (const sess of sessions) {
    let cur = parseTimeToMinutes(sess.startTime);
    const end = parseTimeToMinutes(sess.endTime);
    while (cur + duration <= end) {
      const sTime = minutesToHHMM(cur);
      const eTime = minutesToHHMM(cur + duration);
      const isBlocked = blockedPeriods.some(
        (bp) => cur < parseTimeToMinutes(bp.endTime) && cur + duration > parseTimeToMinutes(bp.startTime)
      );
      if (!isBlocked) {
        slots.push({
          startTime: sTime,
          endTime: eTime,
          startIso: buildColomboDate(dateStr, sTime).toISOString(),
          endIso: buildColomboDate(dateStr, eTime).toISOString(),
        });
      }
      cur += duration;
    }
  }
  return slots;
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export async function handleOnlineConsultationRoutes(req, res, { authUser } = {}) {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname || '';
  if (!pathname.startsWith('/api/online-consultation')) return false;

  const prisma = getPrisma();
  const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';

  // 1. Public: GET /api/online-consultation/availability?date=YYYY-MM-DD
  if (req.method === 'GET' && pathname === '/api/online-consultation/availability') {
    if (!checkRateLimit(clientIp, 60, 60_000)) {
      return sendJson(res, 429, { error: 'Too many requests. Please try again shortly.' });
    }
    const dateStr = String(parsedUrl.query.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return sendJson(res, 400, { error: 'Valid date (YYYY-MM-DD) is required.' });
    }
    const todayStr = getColomboTodayStr();
    if (dateStr < todayStr) {
      return sendJson(res, 200, { date: dateStr, timezone: COLOMBO_TZ, slots: [], message: 'Past dates cannot be booked.' });
    }

    const settings = await getOrCreateSettings(prisma);
    const exceptions = prisma && getDbStatus()
      ? await prisma.onlineConsultationException.findMany({ where: { workspaceId: settings.workspaceId, date: dateStr } })
      : [];

    const rawSlots = generateSlotsForDate(dateStr, settings, exceptions);
    const now = new Date();
    const dayStart = buildColomboDate(dateStr, '00:00');
    const dayEnd = buildColomboDate(dateStr, '23:59');

    const activeAppointments = prisma && getDbStatus()
      ? await prisma.appointment.findMany({
          where: {
            startTime: { lt: dayEnd },
            endTime: { gt: dayStart },
            status: { in: ['confirmed', 'rescheduled', 'pending'] },
          },
          select: { startTime: true, endTime: true, status: true, pendingExpiresAt: true },
        })
      : [];

    const maxCap = Math.max(1, Number(settings.maxCapacityPerSlot) || 1);
    const availableSlots = rawSlots.map((slot) => {
      const sStart = new Date(slot.startIso);
      const sEnd = new Date(slot.endIso);
      const isPast = sStart <= now;
      const overlappingCount = activeAppointments.filter((apt) => {
        if (apt.status === 'pending' && apt.pendingExpiresAt && new Date(apt.pendingExpiresAt) <= now) {
          return false;
        }
        return new Date(apt.startTime) < sEnd && new Date(apt.endTime) > sStart;
      }).length;
      return {
        ...slot,
        available: !isPast && overlappingCount < maxCap,
        remainingCapacity: isPast ? 0 : Math.max(0, maxCap - overlappingCount),
      };
    });

    return sendJson(res, 200, {
      date: dateStr,
      timezone: settings.timezone || COLOMBO_TZ,
      slotDurationMinutes: settings.slotDurationMinutes,
      slots: availableSlots.filter((s) => s.available),
    });
  }

  // 2. Public: POST /api/online-consultation/bookings
  if (req.method === 'POST' && pathname === '/api/online-consultation/bookings') {
    if (!checkRateLimit(clientIp, 20, 60_000)) {
      return sendJson(res, 429, { error: 'Too many booking attempts. Please wait a minute.' });
    }
    if (!prisma || !getDbStatus()) {
      return sendJson(res, 503, { error: 'Database unavailable.' });
    }

    const body = await readJsonBody(req);
    const fullName = String(body.fullName || '').trim();
    const phone = normalizePhone(body.phone);
    const email = body.email ? String(body.email).trim() : null;
    const notes = body.notes ? String(body.notes).trim() : null;
    const dateStr = String(body.date || '').trim();
    const startTimeStr = String(body.startTime || '').trim();
    const source = ['website', 'facebook', 'whatsapp', 'crm'].includes(body.source) ? body.source : 'website';
    const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).trim() : null;

    if (!fullName || !phone || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(startTimeStr)) {
      return sendJson(res, 400, { error: 'Full name, valid phone number, date, and start time are required.' });
    }
    if (dateStr < getColomboTodayStr()) {
      return sendJson(res, 400, { error: 'Cannot book consultations for past dates.' });
    }

    const settings = await getOrCreateSettings(prisma);
    const entities = await resolveDefaultEntities(prisma, settings);
    if (!entities.branchId || !entities.doctorId || !entities.treatmentId) {
      return sendJson(res, 400, { error: 'Online consultation default branch, doctor, or treatment is not configured.' });
    }

    const duration = Math.max(5, Number(settings.slotDurationMinutes) || 20);
    const startDt = buildColomboDate(dateStr, startTimeStr);
    const endDt = new Date(startDt.getTime() + duration * 60_000);
    if (startDt <= new Date()) {
      return sendJson(res, 400, { error: 'Selected time slot has already passed.' });
    }

    // Check idempotency outside or inside transaction
    if (idempotencyKey) {
      const existing = await prisma.appointment.findUnique({ where: { idempotencyKey } });
      if (existing) {
        return sendJson(res, 200, {
          bookingReference: existing.bookingReference,
          status: existing.status,
          startTime: existing.startTime,
          endTime: existing.endTime,
          bookingSource: existing.bookingSource,
          idempotentReplay: true,
        });
      }
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const tokenExpiresAt = new Date(endDt.getTime() + 7 * 24 * 60 * 60_000);
    const bookingReference = `OC-${dateStr.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const initialStatus = settings.autoConfirm ? 'confirmed' : 'pending';
    const pendingExpiresAt = initialStatus === 'pending'
      ? new Date(Date.now() + (settings.pendingExpiryMinutes || 30) * 60_000)
      : null;

    try {
      const created = await prisma.$transaction(async (tx) => {
        const slotLockKey = `oc_slot_${startDt.toISOString()}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${slotLockKey}))`;
        const now = new Date();
        const overlapping = await tx.appointment.findMany({
          where: {
            startTime: { lt: endDt },
            endTime: { gt: startDt },
            status: { in: ['confirmed', 'rescheduled', 'pending'] },
          },
          select: { id: true, status: true, pendingExpiresAt: true },
        });

        const activeCount = overlapping.filter(
          (a) => !(a.status === 'pending' && a.pendingExpiresAt && new Date(a.pendingExpiresAt) <= now)
        ).length;

        if (activeCount >= (settings.maxCapacityPerSlot || 1)) {
          const err = new Error('Selected time slot is no longer available.');
          err.statusCode = 409;
          throw err;
        }

        // Reuse existing Customer by normalized phone
        let customer = await tx.customer.findFirst({
          where: { OR: [{ phoneNumber: phone }, { whatsappNumber: phone }] },
        });
        if (!customer) {
          customer = await tx.customer.create({
            data: {
              id: `cust_${crypto.randomBytes(8).toString('hex')}`,
              displayName: fullName,
              phoneNumber: phone,
              whatsappNumber: phone,
            },
          });
        }

        const aptId = `apt_${crypto.randomBytes(8).toString('hex')}`;
        const apt = await tx.appointment.create({
          data: {
            id: aptId,
            branchId: entities.branchId,
            doctorId: entities.doctorId,
            treatmentId: entities.treatmentId,
            patientId: customer.id,
            startTime: startDt,
            endTime: endDt,
            status: initialStatus,
            appointmentType: 'online_consultation',
            notes,
            idempotencyKey,
            bookingReference,
            bookingSource: source,
            publicBookingTokenHash: tokenHash,
            publicBookingTokenExpiresAt: tokenExpiresAt,
            pendingExpiresAt,
            notificationStatus: 'pending',
          },
        });

        await tx.appointmentStatusHistory.create({
          data: {
            id: `ash_${crypto.randomBytes(8).toString('hex')}`,
            appointmentId: apt.id,
            previousStatus: null,
            newStatus: initialStatus,
            changedByName: `Public (${source})`,
            reason: 'Online consultation booked',
          },
        });

        return { apt, customer };
      });

      // Fire WhatsApp notification asynchronously without blocking booking response
      sendAppointmentNotification(created.apt, created.customer, initialStatus === 'confirmed' ? 'confirmed' : 'created')
        .then(async (resNotif) => {
          await prisma.appointment.update({
            where: { id: created.apt.id },
            data: { notificationStatus: resNotif?.sent ? 'sent' : 'failed', notificationError: resNotif?.error || null },
          }).catch(() => {});
        })
        .catch(() => {});

      return sendJson(res, 201, {
        bookingReference: created.apt.bookingReference,
        managementToken: rawToken,
        status: created.apt.status,
        clientName: fullName,
        date: dateStr,
        startTime: startTimeStr,
        endTime: minutesToHHMM(parseTimeToMinutes(startTimeStr) + duration),
        bookingSource: source,
      });
    } catch (err) {
      if (err.statusCode === 409) {
        return sendJson(res, 409, { error: err.message });
      }
      return sendJson(res, 500, { error: 'Unable to complete booking.' });
    }
  }

  // 3. Public: GET /api/online-consultation/bookings/:reference?token=...
  const refMatch = pathname.match(/^\/api\/online-consultation\/bookings\/([^/]+)$/);
  if (req.method === 'GET' && refMatch) {
    const reference = decodeURIComponent(refMatch[1]);
    const token = String(parsedUrl.query.token || '');
    if (!token) return sendJson(res, 401, { error: 'Booking management token is required.' });

    const apt = await prisma.appointment.findUnique({
      where: { bookingReference: reference },
      include: { patient: { select: { displayName: true } } },
    });
    if (!apt || !apt.publicBookingTokenHash || apt.publicBookingTokenHash !== hashToken(token)) {
      return sendJson(res, 403, { error: 'Invalid booking reference or token.' });
    }
    if (apt.publicBookingTokenRevokedAt || (apt.publicBookingTokenExpiresAt && apt.publicBookingTokenExpiresAt <= new Date())) {
      return sendJson(res, 403, { error: 'Booking management token has expired or been revoked.' });
    }

    return sendJson(res, 200, {
      bookingReference: apt.bookingReference,
      clientName: apt.patient?.displayName || 'Client',
      startTime: apt.startTime,
      endTime: apt.endTime,
      status: apt.status,
      bookingSource: apt.bookingSource,
    });
  }

  // 4. Public: POST /api/online-consultation/bookings/:reference/cancel
  const cancelMatch = pathname.match(/^\/api\/online-consultation\/bookings\/([^/]+)\/cancel$/);
  if (req.method === 'POST' && cancelMatch) {
    const reference = decodeURIComponent(cancelMatch[1]);
    const body = await readJsonBody(req);
    const token = String(body.token || '');
    if (!token) return sendJson(res, 401, { error: 'Booking management token is required.' });

    const apt = await prisma.appointment.findUnique({ where: { bookingReference: reference } });
    if (!apt || !apt.publicBookingTokenHash || apt.publicBookingTokenHash !== hashToken(token)) {
      return sendJson(res, 403, { error: 'Invalid booking reference or token.' });
    }
    if (apt.publicBookingTokenRevokedAt || (apt.publicBookingTokenExpiresAt && apt.publicBookingTokenExpiresAt <= new Date())) {
      return sendJson(res, 403, { error: 'Booking management token has expired.' });
    }
    if (apt.status === 'cancelled' || apt.status === 'completed') {
      return sendJson(res, 400, { error: `Booking is already ${apt.status}.` });
    }

    const updated = await prisma.appointment.update({
      where: { id: apt.id },
      data: {
        status: 'cancelled',
        cancelledAt: new Date(),
        cancellationReason: body.reason ? String(body.reason).slice(0, 250) : 'Cancelled by client',
      },
    });
    await prisma.appointmentStatusHistory.create({
      data: {
        id: `ash_${crypto.randomBytes(8).toString('hex')}`,
        appointmentId: apt.id,
        previousStatus: apt.status,
        newStatus: 'cancelled',
        changedByName: 'Client (Self-Service)',
        reason: updated.cancellationReason,
      },
    });

    return sendJson(res, 200, { bookingReference: updated.bookingReference, status: updated.status });
  }

  // 5. Public: POST /api/online-consultation/bookings/:reference/reschedule
  const reschedMatch = pathname.match(/^\/api\/online-consultation\/bookings\/([^/]+)\/reschedule$/);
  if (req.method === 'POST' && reschedMatch) {
    const reference = decodeURIComponent(reschedMatch[1]);
    const body = await readJsonBody(req);
    const token = String(body.token || '');
    const dateStr = String(body.date || '');
    const startTimeStr = String(body.startTime || '');
    if (!token) return sendJson(res, 401, { error: 'Booking management token is required.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(startTimeStr)) {
      return sendJson(res, 400, { error: 'Valid date and startTime are required.' });
    }

    const apt = await prisma.appointment.findUnique({ where: { bookingReference: reference } });
    if (!apt || !apt.publicBookingTokenHash || apt.publicBookingTokenHash !== hashToken(token)) {
      return sendJson(res, 403, { error: 'Invalid booking reference or token.' });
    }
    if (apt.publicBookingTokenRevokedAt || (apt.publicBookingTokenExpiresAt && apt.publicBookingTokenExpiresAt <= new Date())) {
      return sendJson(res, 403, { error: 'Booking management token has expired.' });
    }

    const settings = await getOrCreateSettings(prisma);
    const duration = Math.max(5, Number(settings.slotDurationMinutes) || 20);
    const newStart = buildColomboDate(dateStr, startTimeStr);
    const newEnd = new Date(newStart.getTime() + duration * 60_000);
    if (newStart <= new Date()) {
      return sendJson(res, 400, { error: 'Cannot reschedule to a past time.' });
    }

    try {
      const updated = await prisma.$transaction(async (tx) => {
        const slotLockKey = `oc_slot_${newStart.toISOString()}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${slotLockKey}))`;
        const overlapping = await tx.appointment.findMany({
          where: {
            id: { not: apt.id },
            startTime: { lt: newEnd },
            endTime: { gt: newStart },
            status: { in: ['confirmed', 'rescheduled', 'pending'] },
          },
          select: { id: true },
        });
        if (overlapping.length >= (settings.maxCapacityPerSlot || 1)) {
          const err = new Error('Requested new slot is not available.');
          err.statusCode = 409;
          throw err;
        }
        const resApt = await tx.appointment.update({
          where: { id: apt.id },
          data: { startTime: newStart, endTime: newEnd, status: 'rescheduled' },
        });
        await tx.appointmentStatusHistory.create({
          data: {
            id: `ash_${crypto.randomBytes(8).toString('hex')}`,
            appointmentId: apt.id,
            previousStatus: apt.status,
            newStatus: 'rescheduled',
            changedByName: 'Client (Self-Service)',
            reason: `Rescheduled to ${dateStr} ${startTimeStr}`,
          },
        });
        return resApt;
      });
      return sendJson(res, 200, {
        bookingReference: updated.bookingReference,
        status: updated.status,
        startTime: updated.startTime,
        endTime: updated.endTime,
      });
    } catch (err) {
      if (err.statusCode === 409) return sendJson(res, 409, { error: err.message });
      return sendJson(res, 500, { error: 'Unable to reschedule booking.' });
    }
  }

  // Admin / CRM routes below require authenticated user
  if (!authUser) {
    return sendJson(res, 401, { error: 'Authentication required.' });
  }

  // 6. Admin: GET /api/online-consultation/settings
  if (req.method === 'GET' && pathname === '/api/online-consultation/settings') {
    const settings = await getOrCreateSettings(prisma);
    return sendJson(res, 200, { settings });
  }

  // 7. Admin: PUT /api/online-consultation/settings
  if (req.method === 'PUT' && pathname === '/api/online-consultation/settings') {
    const body = await readJsonBody(req);
    const settings = await getOrCreateSettings(prisma);
    const updated = await prisma.onlineConsultationSetting.update({
      where: { id: settings.id },
      data: {
        workingDays: body.workingDays ?? settings.workingDays,
        startTime: body.startTime ?? settings.startTime,
        endTime: body.endTime ?? settings.endTime,
        slotDurationMinutes: body.slotDurationMinutes ?? settings.slotDurationMinutes,
        maxCapacityPerSlot: body.maxCapacityPerSlot ?? settings.maxCapacityPerSlot,
        timezone: body.timezone ?? settings.timezone,
        autoConfirm: typeof body.autoConfirm === 'boolean' ? body.autoConfirm : settings.autoConfirm,
        pendingExpiryMinutes: body.pendingExpiryMinutes ?? settings.pendingExpiryMinutes,
        reminderMinutesBefore: body.reminderMinutesBefore ?? settings.reminderMinutesBefore,
        defaultBranchId: body.defaultBranchId !== undefined ? body.defaultBranchId : settings.defaultBranchId,
        defaultDoctorId: body.defaultDoctorId !== undefined ? body.defaultDoctorId : settings.defaultDoctorId,
        defaultTreatmentId: body.defaultTreatmentId !== undefined ? body.defaultTreatmentId : settings.defaultTreatmentId,
        sessions: body.sessions !== undefined ? body.sessions : settings.sessions,
        updatedById: authUser.id || null,
      },
    });
    return sendJson(res, 200, { settings: updated });
  }

  // 8. Admin: GET /api/online-consultation/exceptions
  if (req.method === 'GET' && pathname === '/api/online-consultation/exceptions') {
    const exceptions = await prisma.onlineConsultationException.findMany({ orderBy: { date: 'asc' } });
    return sendJson(res, 200, { exceptions });
  }

  // 9. Admin: POST /api/online-consultation/exceptions
  if (req.method === 'POST' && pathname === '/api/online-consultation/exceptions') {
    const body = await readJsonBody(req);
    const ex = await prisma.onlineConsultationException.create({
      data: {
        id: `oce_${crypto.randomBytes(8).toString('hex')}`,
        workspaceId: 'default',
        date: String(body.date),
        type: String(body.type || 'blocked_date'),
        startTime: body.startTime || null,
        endTime: body.endTime || null,
        reason: body.reason || null,
        createdById: authUser.id || null,
      },
    });
    return sendJson(res, 201, { exception: ex });
  }

  // 10. Admin: DELETE /api/online-consultation/exceptions/:id
  const exDelMatch = pathname.match(/^\/api\/online-consultation\/exceptions\/([^/]+)$/);
  if (req.method === 'DELETE' && exDelMatch) {
    await prisma.onlineConsultationException.delete({ where: { id: exDelMatch[1] } });
    return sendJson(res, 200, { deleted: true });
  }

  // 11. Admin: GET /api/online-consultation/share-links
  if (req.method === 'GET' && pathname === '/api/online-consultation/share-links') {
    const baseUrl = (process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || 'https://royal-wellness-crm.onrender.com').replace(/\/+$/, '');
    return sendJson(res, 200, {
      links: {
        website: `${baseUrl}/online-consultation?source=website`,
        facebook: `${baseUrl}/online-consultation?source=facebook`,
        whatsapp: `${baseUrl}/online-consultation?source=whatsapp`,
        crm: `${baseUrl}/online-consultation?source=crm`,
      },
    });
  }

  return false;
}
