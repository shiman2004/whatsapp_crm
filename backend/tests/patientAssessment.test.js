import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectApprovedMimeType,
  sanitizeOriginalFilename,
  uploadPrivateAssessmentFile,
} from '../src/patientAssessmentStorage.js';

test('detectApprovedMimeType detects JPEG, PNG, and PDF magic bytes', () => {
  assert.equal(detectApprovedMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(
    detectApprovedMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/png'
  );
  assert.equal(detectApprovedMimeType(Buffer.from('%PDF-1.7\n')), 'application/pdf');
});

test('detectApprovedMimeType rejects spoofed or unsupported files', () => {
  assert.equal(detectApprovedMimeType(Buffer.from('<script>alert(1)</script>')), null);
  assert.equal(detectApprovedMimeType(Buffer.from('MZ\x90\x00')), null);
  assert.equal(detectApprovedMimeType(Buffer.from([])), null);
});

test('sanitizeOriginalFilename prevents path traversal', () => {
  assert.equal(sanitizeOriginalFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeOriginalFilename('my report (1).pdf'), 'my_report__1_.pdf');
});

test('uploadPrivateAssessmentFile fails closed when Supabase is unconfigured', async () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  await assert.rejects(
    () => uploadPrivateAssessmentFile('inv-1', 'test.pdf', Buffer.from('%PDF-1.4')),
    (err) => err.code === 'STORAGE_UNCONFIGURED' && err.status === 503
  );

  if (prevUrl) process.env.SUPABASE_URL = prevUrl;
  if (prevKey) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
});
