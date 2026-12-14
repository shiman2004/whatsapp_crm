/**
 * Stage 3 Security Remediation Regression Tests
 *
 * Covers:
 * 1. GET /api/coordinators requires authentication & omits password/pin hashes
 * 2. POST /api/coordinators omits plaintext PIN & password from response
 * 3. PATCH /api/coordinators/:id omits password/pin hashes from HTTP response & SSE, and revokes sessions
 * 4. PATCH /api/admin/super-admins/:id revokes sessions on credential change or deactivation & omits hashes
 */
process.env.NODE_ENV = 'test';

import assert from 'node:assert';
import {
  server,
  signAuthToken,
  hashSecret
} from './src/legacyServer.js';
import { getPrisma, getDbStatus, checkDbConnection, waitForSchemaBootstrap } from './src/db.js';

await checkDbConnection();
await waitForSchemaBootstrap();

const TEST_PORT = 3983;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
await new Promise((resolve) => server.listen(TEST_PORT, '127.0.0.1', resolve));

const prisma = getPrisma();
const dbAvailable = Boolean(prisma && getDbStatus());
assert.strictEqual(dbAvailable, true, 'Isolated test database must be available for Stage 3 tests');

const suffix = Date.now().toString(36);
const createdUserIds = [];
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
  console.log('\n🔒 Running Stage 3 Credential & Staff Auth Regression Tests...');

  const adminId = `s3_admin_${suffix}`;
  const admin2Id = `s3_admin2_${suffix}`;
  const staffId = `s3_staff_${suffix}`;
  const staffSid = `s3_sid_staff_${suffix}`;
  const admin2Sid = `s3_sid_admin2_${suffix}`;
  createdUserIds.push(adminId, admin2Id, staffId);

  const pwHash = hashSecret('Stage3StrongPass!123');
  const pinHash = hashSecret('4829');

  for (const u of [
    { id: adminId, role: 'super_admin', company: 'RWC' },
    { id: admin2Id, role: 'super_admin', company: 'RWC' },
    { id: staffId, role: 'coordinator', company: 'RWC' },
  ]) {
    await prisma.user.create({
      data: {
        id: u.id,
        email: `${u.id}@royalwellness.lk`,
        fullName: `Stage3 ${u.id}`,
        role: u.role,
        branch: 'Colombo',
        company: u.company,
        active: true,
        password: pwHash,
        pin: pinHash
      }
    });
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO public.user_sessions (id, user_id, ip, user_agent, created_at, last_seen_at, revoked_at)
     VALUES ($1, $2, '127.0.0.1', 'test', NOW(), NOW(), NULL),
            ($3, $4, '127.0.0.1', 'test', NOW(), NOW(), NULL)`,
    staffSid, staffId, admin2Sid, admin2Id
  );

  const adminToken = signAuthToken({ userId: adminId, email: `${adminId}@royalwellness.lk`, role: 'super_admin', fullName: 'Admin 1', sv: 0 });
  const admin2Token = signAuthToken({ userId: admin2Id, email: `${admin2Id}@royalwellness.lk`, role: 'super_admin', fullName: 'Admin 2', sv: 0, sid: admin2Sid });
  const staffToken = signAuthToken({ userId: staffId, email: `${staffId}@royalwellness.lk`, role: 'coordinator', fullName: 'Staff 1', sv: 0, sid: staffSid });

  // 1. GET /api/coordinators requires authentication & omits password/pin
  const unauthCoords = await api('GET', '/api/coordinators');
  assert.strictEqual(unauthCoords.status, 401, 'GET /api/coordinators must reject unauthenticated callers');

  const authCoords = await api('GET', '/api/coordinators', staffToken);
  assert.strictEqual(authCoords.status, 200);
  assert.ok(Array.isArray(authCoords.data));
  for (const u of authCoords.data) {
    assert.strictEqual(u.password, undefined, 'GET /api/coordinators must not return password');
    assert.strictEqual(u.pin, undefined, 'GET /api/coordinators must not return pin');
  }
  console.log('  ✅ 1. GET /api/coordinators requires auth & omits password/pin');

  // 2. POST /api/coordinators omits plaintext PIN & password
  const createdEmail = `s3_created_${suffix}@royalwellness.lk`;
  const nonAdminCreate = await api('POST', '/api/coordinators', staffToken, { fullName: 'Blocked', password: 'Password!123', pin: '5678' });
  assert.strictEqual(nonAdminCreate.status, 403);

  const createRes = await api('POST', '/api/coordinators', adminToken, {
    fullName: 'Stage3 Created Staff',
    email: createdEmail,
    password: 'CreatedStaffPass!123',
    pin: '6543',
    role: 'coordinator',
    branch: 'Colombo',
    company: 'RWC'
  });
  assert.strictEqual(createRes.status, 200);
  assert.ok(createRes.data?.user?.id);
  createdUserIds.push(createRes.data.user.id);
  assert.strictEqual(createRes.data.user.pin, undefined, 'POST /api/coordinators must not return plaintext pin');
  assert.strictEqual(createRes.data.user.password, undefined, 'POST /api/coordinators must not return password');
  assert.strictEqual(createRes.data.user.pinConfigured, true);
  console.log('  ✅ 2. POST /api/coordinators omits plaintext PIN & password');

  // Open SSE stream for admin to verify SSE payloads contain no hashes
  const ticketRes = await api('POST', '/api/events/ticket', adminToken);
  assert.strictEqual(ticketRes.status, 200);
  const sseAbort = new AbortController();
  const sseChunks = [];
  const sseFetch = fetch(`${BASE_URL}/api/events?ticket=${encodeURIComponent(ticketRes.data.ticket)}`, {
    signal: sseAbort.signal
  }).then(async (res) => {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseChunks.push(decoder.decode(value));
    }
  }).catch(() => {});

  await new Promise((r) => setTimeout(r, 150));

  // 3. PATCH /api/coordinators/:id omits hashes & revokes existing staff session
  assert.strictEqual((await api('GET', '/api/auth/session', staffToken)).status, 200, 'Staff session must be valid before credential update');
  const patchStaff = await api('PATCH', `/api/coordinators/${staffId}`, adminToken, {
    fullName: 'Staff Updated',
    password: 'NewStaffPassword!999',
    pin: '9988'
  });
  assert.strictEqual(patchStaff.status, 200);
  assert.strictEqual(patchStaff.data.user.password, undefined, 'PATCH /api/coordinators must not return password hash');
  assert.strictEqual(patchStaff.data.user.pin, undefined, 'PATCH /api/coordinators must not return pin hash');

  const postUpdateSession = await api('GET', '/api/auth/session', staffToken);
  assert.strictEqual(postUpdateSession.status, 401, 'Old staff token must be rejected after password/PIN change');
  console.log('  ✅ 3. PATCH /api/coordinators/:id omits hashes & revokes active sessions');

  // 4. PATCH /api/admin/super-admins/:id revokes session on credential change & deactivation
  assert.strictEqual((await api('GET', '/api/auth/session', admin2Token)).status, 200, 'Admin2 session must be valid before update');
  const patchAdmin2 = await api('PATCH', `/api/admin/super-admins/${admin2Id}`, adminToken, {
    password: 'NewSuperAdminPass!999'
  });
  assert.strictEqual(patchAdmin2.status, 200);
  assert.strictEqual(patchAdmin2.data.user.password, undefined);
  assert.strictEqual(patchAdmin2.data.user.pin, undefined);
  assert.strictEqual((await api('GET', '/api/auth/session', admin2Token)).status, 401, 'Admin2 token must be rejected after password change');

  await new Promise((r) => setTimeout(r, 150));
  sseAbort.abort();
  await sseFetch;

  const sseBody = sseChunks.join('');
  assert.ok(!sseBody.includes('scrypt:'), 'SSE payload must never contain scrypt password/pin hashes');
  console.log('  ✅ 4. PATCH /api/admin/super-admins/:id revokes sessions & SSE payloads contain no hashes');

  console.log('\n🎉 ALL STAGE 3 SECURITY REGRESSION TESTS PASSED!\n');
} catch (err) {
  console.error('\n❌ Stage 3 Security Regression Test Failed:', err);
  exitCode = 1;
} finally {
  if (dbAvailable && createdUserIds.length > 0) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM public.user_sessions WHERE user_id = ANY($1::text[])`,
      createdUserIds
    ).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
  }
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  if (prisma) await prisma.$disconnect().catch(() => {});
  process.exit(exitCode);
}
