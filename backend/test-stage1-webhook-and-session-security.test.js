/**
 * Stage 1 Security Remediation Regression Tests
 *
 * Covers:
 * 1. Meta webhook signature verification (fail-closed across all routes & production mode)
 * 2. Session revocation, session_version, locked_until, and DB failure fail-closed (503)
 */
process.env.NODE_ENV = 'test';
process.env.META_APP_SECRET = 'stage1-test-meta-secret-123456';

import assert from 'node:assert';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  server,
  signAuthToken,
  hashSecret,
  authenticateRequest,
  verifyMetaSignature
} from './src/legacyServer.js';
import { getPrisma, getDbStatus, checkDbConnection, waitForSchemaBootstrap } from './src/db.js';

function signMetaBody(body, secret = process.env.META_APP_SECRET) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
}

const TEST_PORT = 3981;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

await checkDbConnection();
await waitForSchemaBootstrap();
await new Promise((resolve) => server.listen(TEST_PORT, '127.0.0.1', resolve));

const prisma = getPrisma();
const dbAvailable = Boolean(prisma && getDbStatus());
assert.strictEqual(dbAvailable, true, 'Isolated test database must be available for Stage 1 session tests');
const suffix = Date.now().toString(36);
const createdUserIds = [];
let exitCode = 0;

try {
  console.log('\n🔒 Running Stage 1 Security Regression Tests...');

  // -------------------------------------------------------------------------
  // PART 1: Meta Webhook Signature Verification
  // -------------------------------------------------------------------------
  const samplePayload = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba_stage1', changes: [] }]
  });
  const validSig = signMetaBody(samplePayload);

  // 1.1 Direct unit checks
  assert.strictEqual(verifyMetaSignature(samplePayload, validSig), true, 'Valid signature must pass');
  assert.strictEqual(verifyMetaSignature(samplePayload, undefined), false, 'Missing signature must fail closed');
  assert.strictEqual(verifyMetaSignature(samplePayload, null), false, 'Null signature must fail closed');
  assert.strictEqual(verifyMetaSignature(samplePayload, 'not-sha256'), false, 'Malformed signature must fail closed');
  assert.strictEqual(verifyMetaSignature(samplePayload, 'sha256=' + 'a'.repeat(64)), false, 'Invalid HMAC must fail closed');
  assert.strictEqual(verifyMetaSignature(samplePayload, validSig, ''), false, 'Missing secret must fail closed');
  assert.strictEqual(verifyMetaSignature(samplePayload, signMetaBody(samplePayload, 'change_me'), 'change_me'), false, 'Placeholder secret must fail closed');
  assert.strictEqual(verifyMetaSignature(samplePayload + ' ', validSig), false, 'Modified raw body must fail closed');
  console.log('  ✅ Webhook unit checks passed');

  // 1.2 Production-mode subprocess check (NODE_ENV=production, META_REQUIRE_SIGNATURE unset)
  const prodCheckScript = `
    import assert from 'node:assert';
    import crypto from 'node:crypto';
    const { verifyMetaSignature } = await import('./src/legacyServer.js');
    const body = '{"object":"whatsapp_business_account","entry":[]}';
    const secret = 'prod-real-secret-987654321';
    const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
    assert.strictEqual(verifyMetaSignature(body, sig, secret), true);
    assert.strictEqual(verifyMetaSignature(body, undefined, secret), false);
    assert.strictEqual(verifyMetaSignature(body, 'sha256=bad', secret), false);
    assert.strictEqual(verifyMetaSignature(body, 'sha256=' + '0'.repeat(64), secret), false);
    assert.strictEqual(verifyMetaSignature(body, sig, ''), false);
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', prodCheckScript], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      JWT_SECRET: 'stage1-prod-check-jwt-secret-min-32-chars!!',
      META_APP_SECRET: '',
      META_REQUIRE_SIGNATURE: ''
    },
    stdio: 'pipe'
  });
  console.log('  ✅ Production-mode fail-closed check passed (META_REQUIRE_SIGNATURE unset)');

  // 1.3 HTTP checks across all 4 webhook routes
  for (const route of ['/api/webhook', '/webhook', '/api/meta/webhook', '/meta/webhook']) {
    const okRes = await fetch(`${BASE_URL}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': validSig },
      body: samplePayload
    });
    assert.strictEqual(okRes.status, 200, `${route} must accept valid signature`);

    const missingRes = await fetch(`${BASE_URL}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: samplePayload
    });
    assert.strictEqual(missingRes.status, 401, `${route} must reject missing signature`);

    const badRes = await fetch(`${BASE_URL}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) },
      body: samplePayload
    });
    assert.strictEqual(badRes.status, 401, `${route} must reject invalid signature`);

    const malformedRes = await fetch(`${BASE_URL}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'malformed' },
      body: samplePayload
    });
    assert.strictEqual(malformedRes.status, 401, `${route} must reject malformed signature`);

    const tamperedRes = await fetch(`${BASE_URL}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': validSig },
      body: samplePayload + ' '
    });
    assert.strictEqual(tamperedRes.status, 401, `${route} must reject modified raw body`);
  }
  console.log('  ✅ All 4 webhook HTTP routes enforce strict signature verification');

  // -------------------------------------------------------------------------
  // PART 2: Session Revocation, Lockout, and DB Failure Fail-Closed Checks
  // -------------------------------------------------------------------------
  if (dbAvailable) {
    const userId = `stage1_user_${suffix}`;
    const sessionId = `stage1_sid_${suffix}`;
    const revokedSessionId = `stage1_revoked_sid_${suffix}`;
    createdUserIds.push(userId);

    await prisma.user.create({
      data: {
        id: userId,
        email: `${userId}@royalwellness.lk`,
        fullName: 'Stage 1 Test User',
        role: 'coordinator',
        branch: 'Colombo',
        company: 'RWC',
        active: true,
        password: hashSecret('Stage1ValidPass!123'),
        pin: hashSecret('9182')
      }
    });
    await prisma.$executeRawUnsafe(
      `UPDATE public.users SET session_version = 2, locked_until = NULL WHERE id = $1`,
      userId
    );
    await prisma.$executeRawUnsafe(
      `INSERT INTO public.user_sessions (id, user_id, ip, user_agent, created_at, last_seen_at, revoked_at)
       VALUES ($1, $2, '127.0.0.1', 'test', NOW(), NOW(), NULL),
              ($3, $2, '127.0.0.1', 'test', NOW(), NOW(), NOW())`,
      sessionId, userId, revokedSessionId
    );

    const validToken = signAuthToken({
      userId,
      email: `${userId}@royalwellness.lk`,
      role: 'coordinator',
      fullName: 'Stage 1 Test User',
      sv: 2,
      sid: sessionId
    });
    const revokedSidToken = signAuthToken({
      userId,
      email: `${userId}@royalwellness.lk`,
      role: 'coordinator',
      fullName: 'Stage 1 Test User',
      sv: 2,
      sid: revokedSessionId
    });
    const staleSvToken = signAuthToken({
      userId,
      email: `${userId}@royalwellness.lk`,
      role: 'coordinator',
      fullName: 'Stage 1 Test User',
      sv: 1,
      sid: sessionId
    });

    // 2.1 Valid session accepted (200)
    const validAuth = await authenticateRequest({ headers: { authorization: `Bearer ${validToken}` } }, { query: {} });
    assert.strictEqual(validAuth.user?.id, userId, 'Valid active session must authenticate');
    const validHttp = await fetch(`${BASE_URL}/api/auth/session`, {
      headers: { Authorization: `Bearer ${validToken}` }
    });
    assert.strictEqual(validHttp.status, 200, 'Valid active session HTTP check must return 200');
    console.log('  ✅ Valid session accepted');

    // 2.2 Revoked session rejected (401)
    const revokedAuth = await authenticateRequest({ headers: { authorization: `Bearer ${revokedSidToken}` } }, { query: {} });
    assert.strictEqual(revokedAuth.user, null);
    assert.strictEqual(revokedAuth.status, 401);
    console.log('  ✅ Revoked session rejected (401)');

    // 2.3 Session-version mismatch rejected (401)
    const staleAuth = await authenticateRequest({ headers: { authorization: `Bearer ${staleSvToken}` } }, { query: {} });
    assert.strictEqual(staleAuth.user, null);
    assert.strictEqual(staleAuth.status, 401);
    console.log('  ✅ Session-version mismatch rejected (401)');

    // 2.4 Locked account rejected (401)
    await prisma.$executeRawUnsafe(
      `UPDATE public.users SET locked_until = NOW() + INTERVAL '1 hour' WHERE id = $1`,
      userId
    );
    const lockedAuth = await authenticateRequest({ headers: { authorization: `Bearer ${validToken}` } }, { query: {} });
    assert.strictEqual(lockedAuth.user, null);
    assert.strictEqual(lockedAuth.status, 401);
    await prisma.$executeRawUnsafe(`UPDATE public.users SET locked_until = NULL WHERE id = $1`, userId);
    console.log('  ✅ Locked account rejected (401)');

    // 2.5 DB failure during user security-state lookup -> fails closed with 503
    const origQueryRawUnsafe = prisma.$queryRawUnsafe.bind(prisma);
    prisma.$queryRawUnsafe = async (sql, ...args) => {
      if (String(sql).includes('FROM public.users')) {
        throw new Error('Simulated DB failure on public.users');
      }
      return origQueryRawUnsafe(sql, ...args);
    };
    try {
      const dbErrUserAuth = await authenticateRequest({ headers: { authorization: `Bearer ${validToken}` } }, { query: {} });
      assert.strictEqual(dbErrUserAuth.user, null, 'User lookup DB failure must not authenticate');
      assert.strictEqual(dbErrUserAuth.status, 503, 'User lookup DB failure must return 503');

      const dbErrUserHttp = await fetch(`${BASE_URL}/api/auth/session`, {
        headers: { Authorization: `Bearer ${validToken}` }
      });
      assert.strictEqual(dbErrUserHttp.status, 503, 'HTTP /api/auth/session must return 503 on user lookup DB failure');
    } finally {
      prisma.$queryRawUnsafe = origQueryRawUnsafe;
    }
    console.log('  ✅ Account security-state DB failure fails closed (503)');

    // 2.6 DB failure during session revocation lookup -> fails closed with 503
    prisma.$queryRawUnsafe = async (sql, ...args) => {
      if (String(sql).includes('FROM public.user_sessions')) {
        throw new Error('Simulated DB failure on public.user_sessions');
      }
      return origQueryRawUnsafe(sql, ...args);
    };
    try {
      const dbErrSidAuth = await authenticateRequest({ headers: { authorization: `Bearer ${revokedSidToken}` } }, { query: {} });
      assert.strictEqual(dbErrSidAuth.user, null, 'Session lookup DB failure must not authenticate');
      assert.strictEqual(dbErrSidAuth.status, 503, 'Session lookup DB failure must return 503');

      const dbErrSidHttp = await fetch(`${BASE_URL}/api/auth/session`, {
        headers: { Authorization: `Bearer ${revokedSidToken}` }
      });
      assert.strictEqual(dbErrSidHttp.status, 503, 'HTTP /api/auth/session must return 503 on session lookup DB failure');
    } finally {
      prisma.$queryRawUnsafe = origQueryRawUnsafe;
    }
    console.log('  ✅ Session revocation DB failure fails closed (503)');
  } else {
    console.log('  ⚠️ Database unavailable; skipping DB-backed session tests');
  }

  console.log('\n🎉 ALL STAGE 1 SECURITY REGRESSION TESTS PASSED!\n');
} catch (err) {
  console.error('\n❌ Stage 1 Security Regression Test Failed:', err);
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
  if (prisma) {
    await prisma.$disconnect().catch(() => {});
  }
  process.exit(exitCode);
}
