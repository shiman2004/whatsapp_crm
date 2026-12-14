/**
 * Stage 4 Security Remediation Regression Tests
 *
 * Covers:
 * 1. Base64 upload extension allowlist & path-traversal containment
 * 2. /uploads/ security headers (X-Content-Type-Options: nosniff, CSP sandbox), auth, & bad URI handling
 * 3. Hardcoded Meta webhook verify_token ('royal_wellness_token_2026') rejected
 * 4. Short/invalid phone-number matching blocked in inbound webhook & marketing consent automation
 */
process.env.NODE_ENV = 'test';
process.env.META_VERIFY_TOKEN = 'stage4-configured-verify-token-xyz';
process.env.META_APP_SECRET = 'stage4-meta-app-secret-123456789';

import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  server,
  signAuthToken,
  hashSecret
} from './src/legacyServer.js';
import { processMarketingInboundMessage } from './src/modules/marketing/services/marketingConsentAutomation.service.js';
import { getPrisma, getDbStatus, checkDbConnection, waitForSchemaBootstrap } from './src/db.js';

await checkDbConnection();
await waitForSchemaBootstrap();

const TEST_PORT = 3984;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
await new Promise((resolve) => server.listen(TEST_PORT, '127.0.0.1', resolve));

const prisma = getPrisma();
const dbAvailable = Boolean(prisma && getDbStatus());
assert.strictEqual(dbAvailable, true, 'Isolated test database must be available for Stage 4 tests');

const suffix = Date.now().toString(36);
const createdUserIds = [];
const createdCustomerIds = [];
const createdUploadFiles = [];
let exitCode = 0;

function signMeta(body) {
  return 'sha256=' + crypto.createHmac('sha256', process.env.META_APP_SECRET).update(body).digest('hex');
}

try {
  console.log('\n🔒 Running Stage 4 Upload, Webhook Token & Phone Matching Tests...');

  const adminId = `s4_admin_${suffix}`;
  createdUserIds.push(adminId);
  await prisma.user.create({
    data: {
      id: adminId,
      email: `${adminId}@royalwellness.lk`,
      fullName: 'Stage4 Admin',
      role: 'super_admin',
      branch: 'Colombo',
      company: 'RWC',
      active: true,
      password: hashSecret('Stage4Pass!123'),
      pin: hashSecret('4123')
    }
  });
  const adminToken = signAuthToken({ userId: adminId, email: `${adminId}@royalwellness.lk`, role: 'super_admin', fullName: 'Stage4 Admin', sv: 0 });

  // 1. Upload path traversal & unsafe extension sanitization
  const tinyPngBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const uploadDir = path.resolve(process.cwd(), 'public', 'uploads');

  for (const evilName of ['a.jpg/../../evil.js', 'xss.html', 'vector.svg']) {
    const res = await fetch(`${BASE_URL}/api/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ dataUrl: tinyPngBase64, type: 'document', fileName: evilName })
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(data.mediaUrl.includes('.bin?'), `Unsafe extension "${evilName}" must be sanitized to .bin, got ${data.mediaUrl}`);
    const savedName = path.basename(new URL(data.mediaUrl, BASE_URL).pathname);
    assert.ok(fs.existsSync(path.join(uploadDir, savedName)));
    createdUploadFiles.push(path.join(uploadDir, savedName));
  }

  // Valid upload & security headers on /uploads/
  const okUpload = await fetch(`${BASE_URL}/api/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ dataUrl: tinyPngBase64, type: 'image', fileName: 'valid-photo.png' })
  });
  assert.strictEqual(okUpload.status, 200);
  const okData = await okUpload.json();
  assert.ok(okData.mediaUrl.includes('.png?'));
  const okSavedName = path.basename(new URL(okData.mediaUrl, BASE_URL).pathname);
  createdUploadFiles.push(path.join(uploadDir, okSavedName));

  // Unauthenticated /uploads/ without signed query -> 401
  const unauthUploadGet = await fetch(`${BASE_URL}/uploads/${okSavedName}`);
  assert.strictEqual(unauthUploadGet.status, 401);

  // Authenticated /uploads/ -> 200 with nosniff + sandbox CSP
  const authUploadGet = await fetch(`${BASE_URL}/uploads/${okSavedName}`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.strictEqual(authUploadGet.status, 200);
  assert.strictEqual(authUploadGet.headers.get('x-content-type-options'), 'nosniff');
  assert.strictEqual(authUploadGet.headers.get('content-security-policy'), "default-src 'none'; sandbox");

  // Malformed percent encoding -> 400
  const badEncodingRes = await fetch(`${BASE_URL}/uploads/%E0%A4%A`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.strictEqual(badEncodingRes.status, 400);
  console.log('  ✅ 1 & 2. Upload traversal blocked, extensions allowlisted, and /uploads/ security headers verified');

  // 3. Hardcoded webhook verify_token rejected
  const defaultTokenRes = await fetch(`${BASE_URL}/api/webhook?hub.mode=subscribe&hub.verify_token=royal_wellness_token_2026&hub.challenge=chal123`);
  assert.strictEqual(defaultTokenRes.status, 403, 'Hardcoded royal_wellness_token_2026 must be rejected');

  const validTokenRes = await fetch(`${BASE_URL}/api/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(process.env.META_VERIFY_TOKEN)}&hub.challenge=chal123`);
  assert.strictEqual(validTokenRes.status, 200);
  assert.strictEqual(await validTokenRes.text(), 'chal123');
  console.log('  ✅ 3. Hardcoded webhook verify_token rejected & configured token accepted');

  // 4. Short phone-number matching blocked
  const targetCustId = `s4_cust_${suffix}`;
  createdCustomerIds.push(targetCustId);
  await prisma.customer.create({
    data: {
      id: targetCustId,
      whatsappNumber: `+9477${String(Date.now()).slice(-6)}1`,
      displayName: 'Stage4 Existing Patient'
    }
  });

  const shortPhonePayload = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{
      id: 'waba_s4',
      changes: [{
        field: 'messages',
        value: {
          messaging_product: 'whatsapp',
          metadata: { display_phone_number: '94706393353', phone_number_id: '1358157244046701' },
          contacts: [{ profile: { name: 'Spoofed' }, wa_id: '1' }],
          messages: [{ from: '1', id: `wamid_s4_${suffix}`, timestamp: '1700000000', text: { body: 'Hi' }, type: 'text' }]
        }
      }]
    }]
  });
  const shortRes = await fetch(`${BASE_URL}/api/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signMeta(shortPhonePayload) },
    body: shortPhonePayload
  });
  assert.strictEqual(shortRes.status, 200);

  const leadsForTarget = await prisma.lead.findMany({ where: { customerId: targetCustId } });
  assert.strictEqual(leadsForTarget.length, 0, 'Short 1-digit phone must not match existing customer');

  const marketingShort = await processMarketingInboundMessage({
    prisma,
    company: 'RWC',
    phone: '1',
    text: 'STOP',
    messageId: `wamid_mkt_s4_${suffix}`
  });
  assert.strictEqual(marketingShort, null, 'Short phone must return null in processMarketingInboundMessage');
  console.log('  ✅ 4. Short phone-number matching blocked in webhook & marketing consent automation');

  console.log('\n🎉 ALL STAGE 4 SECURITY REGRESSION TESTS PASSED!\n');
} catch (err) {
  console.error('\n❌ Stage 4 Security Regression Test Failed:', err);
  exitCode = 1;
} finally {
  for (const f of createdUploadFiles) {
    try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
  }
  if (dbAvailable) {
    if (createdCustomerIds.length) await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } }).catch(() => {});
    if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
  }
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  if (prisma) await prisma.$disconnect().catch(() => {});
  process.exit(exitCode);
}
