/**
 * Stage 6 regression tests:
 * - UI moduleAccess in GET /api/auth/session fails closed (all false) for non-super_admin on DB/policy error.
 * - Super admin still receives full moduleAccess.
 * - Normal non-super_admin policy resolution continues to work.
 */
process.env.NODE_ENV = 'test';

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  checkDbConnection,
  waitForSchemaBootstrap,
  getPrisma,
  getDbStatus,
} from './src/db.js';
import { server, signAuthToken } from './src/legacyServer.js';

await checkDbConnection();
await waitForSchemaBootstrap();

const prisma = getPrisma();
assert.ok(prisma && getDbStatus(), 'Stage 6 test requires isolated test DB');

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const BASE_URL = `http://127.0.0.1:${port}`;

async function createSessionToken(user) {
  const sid = crypto.randomUUID();
  await prisma.userSession.create({
    data: {
      id: sid,
      userId: user.id,
      tokenVersion: user.session_version ?? 1,
    },
  });
  const token = signAuthToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    fullName: user.name,
    sv: user.session_version ?? 1,
    sid,
  });
  return { token, sid };
}

const createdSessionIds = [];
const createdUserIds = [];

try {
  const saId = `stage6-sa-${Date.now()}`;
  const staffId = `stage6-staff-${Date.now()}`;
  await prisma.user.create({
    data: {
      id: saId,
      fullName: 'Stage6 SuperAdmin',
      email: `${saId}@test.local`,
      role: 'super_admin',
      active: true,
      sessionVersion: 1,
    },
  });
  createdUserIds.push(saId);

  await prisma.user.create({
    data: {
      id: staffId,
      fullName: 'Stage6 Coordinator',
      email: `${staffId}@test.local`,
      role: 'coordinator',
      active: true,
      sessionVersion: 1,
    },
  });
  createdUserIds.push(staffId);

  const saSession = await createSessionToken({ id: saId, email: `${saId}@test.local`, role: 'super_admin', name: 'Stage6 SuperAdmin', session_version: 1 });
  createdSessionIds.push(saSession.sid);

  const staffSession = await createSessionToken({ id: staffId, email: `${staffId}@test.local`, role: 'coordinator', name: 'Stage6 Coordinator', session_version: 1 });
  createdSessionIds.push(staffSession.sid);

  // Test 1: Super admin receives all true moduleAccess
  const saRes = await fetch(`${BASE_URL}/api/auth/session`, {
    headers: { Authorization: `Bearer ${saSession.token}` },
  });
  assert.strictEqual(saRes.status, 200);
  const saData = await saRes.json();
  assert.strictEqual(saData.user.moduleAccess.crm, true);
  assert.strictEqual(saData.user.moduleAccess.system, true);
  assert.strictEqual(saData.user.moduleAccess.reports, true);
  console.log('✓ Test 1 passed: super_admin receives full moduleAccess');

  // Test 2: Non-super_admin normal policy resolution
  const normalRes = await fetch(`${BASE_URL}/api/auth/session`, {
    headers: { Authorization: `Bearer ${staffSession.token}` },
  });
  assert.strictEqual(normalRes.status, 200);
  const normalData = await normalRes.json();
  assert.strictEqual(typeof normalData.user.moduleAccess.crm, 'boolean');
  assert.strictEqual(normalData.user.moduleAccess.system, false, 'coordinator should not have system moduleAccess');
  console.log('✓ Test 2 passed: non-super_admin receives policy-computed moduleAccess');

  // Test 3: Non-super_admin moduleAccess fails closed (all false) when security_permission_profiles lookup throws
  const origQueryRawUnsafe = prisma.$queryRawUnsafe.bind(prisma);
  prisma.$queryRawUnsafe = async (sql, ...args) => {
    if (String(sql).includes('security_permission_profiles')) {
      throw new Error('Simulated DB error in security_permission_profiles lookup');
    }
    return origQueryRawUnsafe(sql, ...args);
  };
  try {
    const errRes = await fetch(`${BASE_URL}/api/auth/session`, {
      headers: { Authorization: `Bearer ${staffSession.token}` },
    });
    assert.strictEqual(errRes.status, 200);
    const errData = await errRes.json();
    const ma = errData.user.moduleAccess;
    for (const mod of ['crm', 'exam', 'clinical', 'marketing', 'reports', 'staff', 'system']) {
      assert.strictEqual(ma[mod], false, `moduleAccess.${mod} must fail closed to false on error`);
    }
    console.log('✓ Test 3 passed: non-super_admin moduleAccess fails closed to all false on DB/policy error');
  } finally {
    prisma.$queryRawUnsafe = origQueryRawUnsafe;
  }
} finally {
  if (createdSessionIds.length) {
    await prisma.userSession.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
  }
  if (createdUserIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
  }
  server.close();
  process.exit(0);
}
