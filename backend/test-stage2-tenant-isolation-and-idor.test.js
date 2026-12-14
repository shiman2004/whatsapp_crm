/**
 * Stage 2 Security Remediation Regression Tests
 *
 * Covers:
 * - Finding A: getActorCompanyMemberships fail-closed & no implicit RWC default
 * - Finding B: resolveActorPermissionOverrides fail-closed & explicit-deny precedence
 * - Finding C: authorize() 'ALL' company scope enforcement
 * - Finding D: appointmentRoutes.js cross-company IDOR protection
 * - Finding E: GET /api/patients/search company isolation
 * - Finding F: settingsRoutes.js /api/custom-fields/values/* IDOR protection
 */
process.env.NODE_ENV = 'test';

import assert from 'node:assert';
import crypto from 'node:crypto';
import {
  server,
  signAuthToken,
  hashSecret
} from './src/legacyServer.js';
import {
  getActorCompanyMemberships,
  resolveActorPermissionOverrides,
  authorize,
  AuthorizationError
} from './src/authorizationService.js';
import { getPrisma, getDbStatus, checkDbConnection, waitForSchemaBootstrap } from './src/db.js';

await checkDbConnection();
await waitForSchemaBootstrap();

const TEST_PORT = 3982;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
await new Promise((resolve) => server.listen(TEST_PORT, '127.0.0.1', resolve));

const prisma = getPrisma();
const dbAvailable = Boolean(prisma && getDbStatus());
assert.strictEqual(dbAvailable, true, 'Isolated test database must be available for Stage 2 tests');

const suffix = Date.now().toString(36);
const createdUserIds = [];
const createdBranchIds = [];
const createdRoomIds = [];
const createdDoctorIds = [];
const createdScheduleIds = [];
const createdBlockIds = [];
const createdApptIds = [];
const createdLeadIds = [];
const createdCustomerIds = [];
let exitCode = 0;

async function api(method, path, token = null, body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

try {
  console.log('\n🔒 Running Stage 2 Tenant Isolation & IDOR Regression Tests...');

  // Seed actors
  const adminId = `s2_admin_${suffix}`;
  const rwcOfficerId = `s2_rwc_off_${suffix}`;
  const crasOfficerId = `s2_cras_off_${suffix}`;
  const noMemberId = `s2_nomem_${suffix}`;
  const multiMemberId = `s2_multi_${suffix}`;
  createdUserIds.push(adminId, rwcOfficerId, crasOfficerId, noMemberId, multiMemberId);

  const pwHash = hashSecret('Stage2StrongPass!123');
  const pinHash = hashSecret('8273');

  for (const u of [
    { id: adminId, role: 'super_admin', company: 'RWC' },
    { id: rwcOfficerId, role: 'leads_officer', company: 'RWC' },
    { id: crasOfficerId, role: 'leads_officer', company: 'CRAS' },
    { id: noMemberId, role: 'leads_officer', company: 'RWC' },
    { id: multiMemberId, role: 'exam_coordinator', company: 'RWC' },
  ]) {
    await prisma.user.create({
      data: {
        id: u.id,
        email: `${u.id}@royalwellness.lk`,
        fullName: `Stage2 ${u.id}`,
        role: u.role,
        branch: 'Colombo',
        company: u.company,
        active: true,
        password: pwHash,
        pin: pinHash
      }
    });
  }

  // Memberships: rwcOfficer -> RWC; crasOfficer -> CRAS; noMember -> inactive RWC only; multiMember -> RWC + CRAS
  await prisma.companyMembership.createMany({
    data: [
      { userId: rwcOfficerId, company: 'RWC', active: true, isDefault: true },
      { userId: crasOfficerId, company: 'CRAS', active: true, isDefault: true },
      { userId: noMemberId, company: 'RWC', active: false, isDefault: true },
      { userId: multiMemberId, company: 'RWC', active: true, isDefault: true },
      { userId: multiMemberId, company: 'CRAS', active: true, isDefault: false },
    ]
  });

  const adminToken = signAuthToken({ userId: adminId, email: `${adminId}@royalwellness.lk`, role: 'super_admin', fullName: 'Admin', sv: 0 });
  const rwcToken = signAuthToken({ userId: rwcOfficerId, email: `${rwcOfficerId}@royalwellness.lk`, role: 'leads_officer', fullName: 'RWC Officer', sv: 0 });
  const crasToken = signAuthToken({ userId: crasOfficerId, email: `${crasOfficerId}@royalwellness.lk`, role: 'leads_officer', fullName: 'CRAS Officer', sv: 0 });

  // -------------------------------------------------------------------------
  // FINDING A: getActorCompanyMemberships
  // -------------------------------------------------------------------------
  assert.deepStrictEqual(await getActorCompanyMemberships(adminId, 'super_admin'), ['RWC', 'CRAS', 'AHC', 'ALL']);
  assert.deepStrictEqual(await getActorCompanyMemberships(rwcOfficerId, 'leads_officer'), ['RWC']);
  assert.deepStrictEqual((await getActorCompanyMemberships(multiMemberId, 'exam_coordinator')).sort(), ['CRAS', 'RWC']);
  assert.deepStrictEqual(await getActorCompanyMemberships(noMemberId, 'leads_officer'), [], 'Inactive/missing membership must not default to RWC');

  const origFindMemberships = prisma.companyMembership.findMany.bind(prisma.companyMembership);
  prisma.companyMembership.findMany = async () => { throw new Error('Simulated DB error'); };
  try {
    await assert.rejects(
      () => getActorCompanyMemberships(rwcOfficerId, 'leads_officer'),
      (err) => err instanceof AuthorizationError && err.status === 503
    );
  } finally {
    prisma.companyMembership.findMany = origFindMemberships;
  }
  console.log('  ✅ Finding A: Company membership fail-closed & no implicit RWC default');

  // -------------------------------------------------------------------------
  // FINDING B: resolveActorPermissionOverrides
  // -------------------------------------------------------------------------
  await prisma.userPermissionOverride.createMany({
    data: [
      { userId: multiMemberId, company: 'RWC', permissionKey: 'exam.course.create_draft', effect: 'allow', scope: 'own', reason: 'test' },
      { userId: multiMemberId, company: 'ALL', permissionKey: 'exam.academic.view', effect: 'allow', scope: 'department', reason: 'test' },
      { userId: multiMemberId, company: 'RWC', permissionKey: 'exam.academic.view', effect: 'deny', scope: null, reason: 'explicit deny' },
      { userId: multiMemberId, company: 'CRAS', permissionKey: 'exam.material.create_draft', effect: 'allow', scope: 'own', reason: 'cras only' },
    ]
  });

  const rwcOverrides = await resolveActorPermissionOverrides(multiMemberId, 'RWC');
  assert.strictEqual(rwcOverrides['exam.course.create_draft']?.effect, 'allow');
  assert.strictEqual(rwcOverrides['exam.academic.view']?.effect, 'deny', 'Explicit deny must win over ALL allow');
  assert.strictEqual(rwcOverrides['exam.material.create_draft'], undefined, 'CRAS override must not affect RWC');

  const crasOverrides = await resolveActorPermissionOverrides(multiMemberId, 'CRAS');
  assert.strictEqual(crasOverrides['exam.material.create_draft']?.effect, 'allow');

  const origFindOverrides = prisma.userPermissionOverride.findMany.bind(prisma.userPermissionOverride);
  prisma.userPermissionOverride.findMany = async () => { throw new Error('Simulated override DB error'); };
  try {
    await assert.rejects(
      () => resolveActorPermissionOverrides(multiMemberId, 'RWC'),
      (err) => err instanceof AuthorizationError && err.status === 503
    );
  } finally {
    prisma.userPermissionOverride.findMany = origFindOverrides;
  }
  console.log('  ✅ Finding B: Permission overrides fail-closed, deny-precedent, & company-scoped');

  // -------------------------------------------------------------------------
  // FINDING C: authorize() 'ALL' company scope
  // -------------------------------------------------------------------------
  const adminAll = await authorize({ id: adminId, role: 'super_admin', company: 'ALL', active: true }, 'crm.contact.view', null, { company: 'ALL' });
  assert.strictEqual(adminAll.allowed, true);

  const rwcAll = await authorize({ id: rwcOfficerId, role: 'leads_officer', company: 'RWC', active: true }, 'crm.contact.view', null, { company: 'ALL' });
  assert.strictEqual(rwcAll.allowed, false);
  assert.strictEqual(rwcAll.code, 'CROSS_COMPANY_FORBIDDEN');

  const rwcToCras = await authorize({ id: rwcOfficerId, role: 'leads_officer', company: 'RWC', active: true }, 'crm.contact.view', null, { company: 'CRAS' });
  assert.strictEqual(rwcToCras.allowed, false);
  assert.strictEqual(rwcToCras.code, 'CROSS_COMPANY_FORBIDDEN');
  console.log('  ✅ Finding C: Special ALL company authorization enforced');

  // -------------------------------------------------------------------------
  // FINDING D & E: appointmentRoutes.js cross-company IDOR & patient search
  // -------------------------------------------------------------------------
  const crasBranchId = `s2-branch-cras-${suffix}`;
  const rwcBranchId = `s2-branch-rwc-${suffix}`;
  const crasRoomId = `s2-room-cras-${suffix}`;
  const crasDocId = `s2-doc-${suffix}`;
  const crasSchedId = `s2-sched-${suffix}`;
  const crasBlockId = `s2-block-${suffix}`;
  createdBranchIds.push(crasBranchId, rwcBranchId);
  createdRoomIds.push(crasRoomId);
  createdDoctorIds.push(crasDocId);
  createdScheduleIds.push(crasSchedId);
  createdBlockIds.push(crasBlockId);

  await prisma.$executeRawUnsafe(
    `INSERT INTO public.branches (id, company, name, code, is_active, created_at, updated_at)
     VALUES ($1, 'CRAS', 'Stage2 CRAS Branch', $2, TRUE, NOW(), NOW()),
            ($3, 'RWC', 'Stage2 RWC Branch', $4, TRUE, NOW(), NOW());`,
    crasBranchId, `CRAS_${suffix}`, rwcBranchId, `RWC_${suffix}`
  );
  await prisma.$executeRawUnsafe(
    `INSERT INTO public.rooms (id, branch_id, name, room_number, is_active, created_at, updated_at)
     VALUES ($1, $2, 'CRAS Room 1', 'C-101', TRUE, NOW(), NOW());`,
    crasRoomId, crasBranchId
  );
  await prisma.doctor.upsert({
    where: { id: crasDocId },
    update: {},
    create: { id: crasDocId, fullName: 'Dr. Stage2', title: 'Specialist', isActive: true }
  });
  await prisma.$executeRawUnsafe(
    `INSERT INTO public.doctor_weekly_schedules (id, doctor_id, branch_id, day_of_week, start_time, end_time, is_active, created_at, updated_at)
     VALUES ($1, $2, $3, 1, '09:00', '17:00', TRUE, NOW(), NOW());`,
    crasSchedId, crasDocId, crasBranchId
  );
  await prisma.$executeRawUnsafe(
    `INSERT INTO public.availability_blocks (id, branch_id, room_id, doctor_id, start_time, end_time, reason)
     VALUES ($1, $2, $3, $4, NOW() + INTERVAL '2 days', NOW() + INTERVAL '2 days 1 hour', 'CRAS block');`,
    crasBlockId, crasBranchId, crasRoomId, crasDocId
  );

  // Seed CRAS & RWC patients/leads/appointments
  const crasCustId = `s2_cust_cras_${suffix}`;
  const rwcCustId = `s2_cust_rwc_${suffix}`;
  const crasLeadId = `s2_lead_cras_${suffix}`;
  const rwcLeadId = `s2_lead_rwc_${suffix}`;
  const crasApptId = `s2-appt-cras-${suffix}`;
  createdCustomerIds.push(crasCustId, rwcCustId);
  createdLeadIds.push(crasLeadId, rwcLeadId);
  createdApptIds.push(crasApptId);

  const uniqueCrasName = `ZetaCrasPatient_${suffix}`;
  const uniqueRwcName = `AlphaRwcPatient_${suffix}`;

  await prisma.customer.create({
    data: { id: crasCustId, whatsappNumber: `+9477${String(Date.now()).slice(-7)}1`, displayName: uniqueCrasName }
  });
  await prisma.customer.create({
    data: { id: rwcCustId, whatsappNumber: `+9477${String(Date.now()).slice(-7)}2`, displayName: uniqueRwcName }
  });
  await prisma.lead.create({
    data: { id: crasLeadId, customerId: crasCustId, company: 'CRAS', source: 'CRAS', stage: 'New' }
  });
  await prisma.lead.create({
    data: { id: rwcLeadId, customerId: rwcCustId, company: 'RWC', source: 'RWC', stage: 'New', assignedTo: rwcOfficerId }
  });

  // Ensure a treatment exists for appointment FK
  const trtRows = await prisma.$queryRawUnsafe(`SELECT id FROM public.treatments LIMIT 1;`);
  const trtId = trtRows?.[0]?.id;
  assert.ok(trtId, 'At least one treatment must exist in test DB');

  await prisma.$executeRawUnsafe(
    `INSERT INTO public.appointments (id, branch_id, room_id, patient_id, lead_id, doctor_id, treatment_id, start_time, end_time, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() + INTERVAL '3 days', NOW() + INTERVAL '3 days 30 minutes', 'booked', NOW(), NOW());`,
    crasApptId, crasBranchId, crasRoomId, crasCustId, crasLeadId, crasDocId, trtId
  );

  // Unauthenticated -> 401
  assert.strictEqual((await api('GET', '/api/patients/search?q=Zeta')).status, 401);
  assert.strictEqual((await api('PATCH', `/api/rooms/${crasRoomId}`, null, { name: 'X' })).status, 401);

  // Cross-company denials for RWC user against CRAS resources -> 403
  assert.strictEqual((await api('PATCH', `/api/rooms/${crasRoomId}`, rwcToken, { name: 'Hijack' })).status, 403);
  assert.strictEqual((await api('DELETE', `/api/rooms/${crasRoomId}`, rwcToken)).status, 403);
  assert.strictEqual((await api('PATCH', `/api/doctor-schedules/${crasSchedId}`, rwcToken, { startTime: '10:00' })).status, 403);
  assert.strictEqual((await api('DELETE', `/api/doctor-schedules/${crasSchedId}`, rwcToken)).status, 403);
  assert.strictEqual((await api('POST', '/api/appointments', rwcToken, {
    branchId: crasBranchId, doctorId: crasDocId, treatmentId: trtId,
    startTime: new Date(Date.now() + 5 * 86400000).toISOString(),
    endTime: new Date(Date.now() + 5 * 86400000 + 1800000).toISOString()
  })).status, 403);
  assert.strictEqual((await api('PATCH', `/api/appointments/${crasApptId}`, rwcToken, { notes: 'Hijack' })).status, 403);
  assert.strictEqual((await api('POST', `/api/appointments/${crasApptId}/reschedule`, rwcToken, {
    newStartTime: new Date(Date.now() + 6 * 86400000).toISOString(),
    newEndTime: new Date(Date.now() + 6 * 86400000 + 1800000).toISOString()
  })).status, 403);
  assert.strictEqual((await api('POST', `/api/appointments/${crasApptId}/cancel`, rwcToken, { reason: 'Hijack' })).status, 403);
  assert.strictEqual((await api('PATCH', `/api/appointments/${crasApptId}/status`, rwcToken, { status: 'confirmed' })).status, 403);
  assert.strictEqual((await api('GET', `/api/availability-blocks?branchId=${crasBranchId}`, rwcToken)).status, 403);
  assert.strictEqual((await api('POST', '/api/availability-blocks', rwcToken, {
    branchId: crasBranchId, startTime: new Date().toISOString(), endTime: new Date(Date.now() + 3600000).toISOString(), reason: 'Hijack'
  })).status, 403);
  assert.strictEqual((await api('DELETE', `/api/availability-blocks/${crasBlockId}`, rwcToken)).status, 403);

  // Same-company authorized access -> 200
  assert.strictEqual((await api('PATCH', `/api/rooms/${crasRoomId}`, crasToken, { name: 'CRAS Room Updated' })).status, 200);
  assert.strictEqual((await api('GET', `/api/availability-blocks?branchId=${crasBranchId}`, crasToken)).status, 200);
  console.log('  ✅ Finding D: Cross-company appointment/room/schedule/block IDORs blocked (403)');

  // Finding E: Patient search scoping
  const rwcSearchCras = await api('GET', `/api/patients/search?q=${encodeURIComponent(uniqueCrasName)}`, rwcToken);
  assert.strictEqual(rwcSearchCras.status, 200);
  assert.strictEqual(rwcSearchCras.data.length, 0, 'RWC user must not see CRAS patient in search');

  const crasSearchCras = await api('GET', `/api/patients/search?q=${encodeURIComponent(uniqueCrasName)}`, crasToken);
  assert.strictEqual(crasSearchCras.status, 200);
  assert.strictEqual(crasSearchCras.data.length, 1, 'CRAS user must see CRAS patient in search');
  assert.strictEqual(crasSearchCras.data[0].patientId, crasCustId);

  const adminSearchCras = await api('GET', `/api/patients/search?q=${encodeURIComponent(uniqueCrasName)}`, adminToken);
  assert.strictEqual(adminSearchCras.status, 200);
  assert.strictEqual(adminSearchCras.data.length, 1);
  console.log('  ✅ Finding E: GET /api/patients/search scoped by company');

  // -------------------------------------------------------------------------
  // FINDING F: settingsRoutes.js /api/custom-fields/values/* IDOR
  // -------------------------------------------------------------------------
  assert.strictEqual((await api('GET', `/api/custom-fields/values/lead/${crasLeadId}`)).status, 401);
  assert.strictEqual((await api('GET', `/api/custom-fields/values/lead/${crasLeadId}`, rwcToken)).status, 403);
  assert.strictEqual((await api('PUT', `/api/custom-fields/values/lead/${crasLeadId}`, rwcToken, { values: { x: 1 } })).status, 403);
  assert.strictEqual((await api('GET', `/api/custom-fields/values/appointment/${crasApptId}`, rwcToken)).status, 403);
  assert.strictEqual((await api('GET', `/api/custom-fields/values/patient/${crasCustId}`, rwcToken)).status, 403);
  assert.strictEqual((await api('GET', `/api/custom-fields/values/lead/nonexistent-${suffix}`, rwcToken)).status, 404);
  assert.strictEqual((await api('GET', `/api/custom-fields/values/invalidtype/${crasLeadId}`, rwcToken)).status, 400);

  // Authorized PUT & GET
  const putOwn = await api('PUT', `/api/custom-fields/values/lead/${rwcLeadId}`, rwcToken, { values: { note: 'ok' } });
  assert.strictEqual(putOwn.status, 200);
  const getOwn = await api('GET', `/api/custom-fields/values/lead/${rwcLeadId}`, rwcToken);
  assert.strictEqual(getOwn.status, 200);
  assert.strictEqual(getOwn.data?.values?.note, 'ok');
  console.log('  ✅ Finding F: Custom-field values IDOR blocked (403/404) & authorized access preserved');

  console.log('\n🎉 ALL STAGE 2 SECURITY REGRESSION TESTS PASSED!\n');
} catch (err) {
  console.error('\n❌ Stage 2 Security Regression Test Failed:', err);
  exitCode = 1;
} finally {
  if (dbAvailable) {
    await prisma.systemSetting.deleteMany({ where: { section: 'custom_field_values', scopeId: { in: [...createdLeadIds, ...createdApptIds, ...createdCustomerIds] } } }).catch(() => {});
    if (createdApptIds.length) await prisma.$executeRawUnsafe(`DELETE FROM public.appointments WHERE id = ANY($1::text[])`, createdApptIds).catch(() => {});
    if (createdBlockIds.length) await prisma.$executeRawUnsafe(`DELETE FROM public.availability_blocks WHERE id = ANY($1::text[])`, createdBlockIds).catch(() => {});
    if (createdScheduleIds.length) await prisma.$executeRawUnsafe(`DELETE FROM public.doctor_weekly_schedules WHERE id = ANY($1::text[])`, createdScheduleIds).catch(() => {});
    if (createdRoomIds.length) await prisma.$executeRawUnsafe(`DELETE FROM public.rooms WHERE id = ANY($1::text[])`, createdRoomIds).catch(() => {});
    if (createdBranchIds.length) await prisma.$executeRawUnsafe(`DELETE FROM public.branches WHERE id = ANY($1::text[])`, createdBranchIds).catch(() => {});
    if (createdDoctorIds.length) await prisma.$executeRawUnsafe(`DELETE FROM public.doctors WHERE id = ANY($1::text[])`, createdDoctorIds).catch(() => {});
    if (createdLeadIds.length) await prisma.lead.deleteMany({ where: { id: { in: createdLeadIds } } }).catch(() => {});
    if (createdCustomerIds.length) await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } }).catch(() => {});
    if (createdUserIds.length) {
      await prisma.userPermissionOverride.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.companyMembership.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
  }
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  if (prisma) await prisma.$disconnect().catch(() => {});
  process.exit(exitCode);
}
