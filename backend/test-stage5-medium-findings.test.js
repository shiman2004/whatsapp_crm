/**
 * Stage 5 Security Remediation Regression Tests
 *
 * Covers:
 * 1. ?token= query-string Bearer auth rejected (preserving /api/events/ticket)
 * 2. secretHash.js rejects plaintext fallback & uses runtimeConfig JWT_SECRET
 * 3. Invitation Origin header spoofing blocked
 * 4. Wildcard *.vercel.app / *.onrender.com CORS rejected
 * 5. Media proxy rejects untrusted Meta redirect hosts
 * 6. Access-request provisioning rejects super_admin, immutable capabilities, and ALL company
 */
process.env.NODE_ENV = 'test';

import assert from 'node:assert';
import {
  server,
  signAuthToken,
  hashSecret
} from './src/legacyServer.js';
import { verifySecret, encryptReversible, decryptReversible } from './src/secretHash.js';
import { processMediaRecord } from './src/whatsappMedia.js';
import { createAccessRequest } from './src/securityStore.js';
import { getPrisma, getDbStatus, checkDbConnection, waitForSchemaBootstrap } from './src/db.js';

await checkDbConnection();
await waitForSchemaBootstrap();

const TEST_PORT = 3985;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
await new Promise((resolve) => server.listen(TEST_PORT, '127.0.0.1', resolve));

const prisma = getPrisma();
const dbAvailable = Boolean(prisma && getDbStatus());
assert.strictEqual(dbAvailable, true, 'Isolated test database must be available for Stage 5 tests');

const suffix = Date.now().toString(36);
const createdUserIds = [];
let exitCode = 0;

try {
  console.log('\n🔒 Running Stage 5 Medium-Risk Security Regression Tests...');

  const adminId = `s5_admin_${suffix}`;
  createdUserIds.push(adminId);
  await prisma.user.create({
    data: {
      id: adminId,
      email: `${adminId}@royalwellness.lk`,
      fullName: 'Stage5 Admin',
      role: 'super_admin',
      branch: 'Colombo',
      company: 'RWC',
      active: true,
      password: hashSecret('Stage5Pass!123'),
      pin: hashSecret('5123')
    }
  });
  const adminToken = signAuthToken({ userId: adminId, email: `${adminId}@royalwellness.lk`, role: 'super_admin', fullName: 'Stage5 Admin', sv: 0 });

  // 1. ?token= rejected, /api/events/ticket preserved
  const qsRes = await fetch(`${BASE_URL}/api/auth/session?token=${encodeURIComponent(adminToken)}`);
  assert.strictEqual(qsRes.status, 401, '?token= query auth must be rejected');

  const ticketRes = await fetch(`${BASE_URL}/api/events/ticket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.strictEqual(ticketRes.status, 200);
  const ticketData = await ticketRes.json();
  assert.ok(ticketData.ticket);
  console.log('  ✅ 1. Query-string ?token= rejected & /api/events/ticket preserved');

  // 2. secretHash.js rejects plaintext & preserves enc:v1 / scrypt
  assert.strictEqual(verifySecret('plaintext123', 'plaintext123').match, false, 'Plaintext fallback must be rejected');
  const enc = encryptReversible('smtp-secret-value');
  assert.ok(enc.startsWith('enc:v1:'));
  assert.strictEqual(decryptReversible(enc), 'smtp-secret-value');
  assert.strictEqual(verifySecret('Stage5Pass!123', hashSecret('Stage5Pass!123')).match, true);
  console.log('  ✅ 2. secretHash.js plaintext fallback removed & encryption preserved');

  // 3. Invitation Origin header spoofing blocked
  const origFrontendUrl = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = '';
  try {
    const invRes = await fetch(`${BASE_URL}/api/user-management/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Origin: 'https://evil-phishing.example.com'
      },
      body: JSON.stringify({
        email: `s5_inv_${suffix}@royalwellness.lk`,
        fullName: 'Invited User',
        role: 'coordinator',
        company: 'RWC'
      })
    });
    assert.strictEqual(invRes.status, 201);
    const invData = await invRes.json();
    assert.ok(!String(invData.inviteUrl || '').includes('evil-phishing.example.com'), 'Untrusted Origin must not appear in inviteUrl');
    if (invData.invitation?.userId) createdUserIds.push(invData.invitation.userId);
  } finally {
    if (origFrontendUrl !== undefined) process.env.FRONTEND_URL = origFrontendUrl;
  }
  console.log('  ✅ 3. Invitation Origin header spoofing blocked');

  // 4. Wildcard *.vercel.app / *.onrender.com CORS rejected
  const corsVercel = await fetch(`${BASE_URL}/api/db/status`, {
    headers: { Origin: 'https://evil-app.vercel.app' }
  });
  assert.strictEqual(corsVercel.headers.get('access-control-allow-origin'), null, '*.vercel.app must not be allowed by default');

  const corsRender = await fetch(`${BASE_URL}/api/db/status`, {
    headers: { Origin: 'https://evil-app.onrender.com' }
  });
  assert.strictEqual(corsRender.headers.get('access-control-allow-origin'), null, '*.onrender.com must not be allowed by default');
  console.log('  ✅ 4. Wildcard *.vercel.app & *.onrender.com CORS origins rejected');

  // 5. Media proxy rejects untrusted Meta redirect host
  let evilCalled = false;
  const mockFetch = async (targetUrl) => {
    if (String(targetUrl).startsWith('https://graph.facebook.com/')) {
      return { ok: true, status: 200, json: async () => ({ url: 'https://evil.example.com/steal-token', mime_type: 'image/jpeg' }) };
    }
    if (String(targetUrl).includes('evil.example.com')) {
      evilCalled = true;
    }
    return { ok: false, status: 403 };
  };
  const mediaRec = {
    id: `m_${suffix}`,
    media_id: '12345',
    company: 'RWC',
    lead_id: `l_${suffix}`,
    media_type: 'image',
    mime_type: 'image/jpeg',
    storage_key: `rwc/test_${suffix}.jpg`,
    attempts: 0
  };
  const mockPrismaForMedia = {
    $executeRawUnsafe: async () => 1,
    $queryRawUnsafe: async () => [{ ...mediaRec, status: 'downloading', attempts: 1 }]
  };
  const mediaRes = await processMediaRecord(mockPrismaForMedia, mediaRec, { token: 'secret-token', fetchImpl: mockFetch });
  assert.notStrictEqual(mediaRes?.status, 'ready');
  assert.strictEqual(evilCalled, false, 'Untrusted Meta media URL must never be fetched');
  console.log('  ✅ 5. Media proxy blocks untrusted Meta URLs');

  // 6. Access-request provisioning validation
  await assert.rejects(
    () => createAccessRequest(prisma, { requesterId: adminId, requestType: 'role_assignment', requestedRoleKey: 'super_admin', reason: 'test' }),
    (e) => e.code === 'INVALID_ROLE'
  );
  await assert.rejects(
    () => createAccessRequest(prisma, { requesterId: adminId, requestType: 'permission_override', requestedPermissionKey: 'staff.manage', reason: 'test' }),
    (e) => e.code === 'INVALID_CAPABILITY'
  );
  await assert.rejects(
    () => createAccessRequest(prisma, { requesterId: adminId, requestType: 'cross_company_access', targetCompany: 'ALL', reason: 'test' }),
    (e) => e.code === 'INVALID_COMPANY'
  );
  console.log('  ✅ 6. Access-request provisioning rejects super_admin, immutable capabilities, and ALL');

  console.log('\n🎉 ALL STAGE 5 SECURITY REGRESSION TESTS PASSED!\n');
} catch (err) {
  console.error('\n❌ Stage 5 Security Regression Test Failed:', err);
  exitCode = 1;
} finally {
  if (dbAvailable && createdUserIds.length > 0) {
    await prisma.userInvitation.deleteMany({ where: { email: `s5_inv_${suffix}@royalwellness.lk` } }).catch(() => {});
    await prisma.companyMembership.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
  }
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  if (prisma) await prisma.$disconnect().catch(() => {});
  process.exit(exitCode);
}
