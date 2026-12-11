import crypto from 'node:crypto';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const BUCKET = process.env.PATIENT_ASSESSMENT_STORAGE_BUCKET || 'patient-assessment-private';
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

/**
 * Inspects file magic bytes to detect MIME type. Never trusts browser-supplied Content-Type.
 * Approves only JPEG, PNG, and PDF.
 */
export function detectApprovedMimeType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export function sanitizeOriginalFilename(name) {
  const base = path.basename(String(name || 'document')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 180) || 'document';
}

export async function uploadPrivateAssessmentFile(invitationId, originalFilename, buffer) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const err = new Error('Private medical file storage is not configured.');
    err.status = 503;
    err.code = 'STORAGE_UNCONFIGURED';
    throw err;
  }

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('Empty file is not allowed.');
    err.status = 400;
    err.code = 'EMPTY_FILE';
    throw err;
  }

  if (buffer.length > MAX_FILE_BYTES) {
    const err = new Error('File exceeds the 10 MB maximum size.');
    err.status = 413;
    err.code = 'FILE_TOO_LARGE';
    throw err;
  }

  const detectedMimeType = detectApprovedMimeType(buffer);
  if (!detectedMimeType) {
    const err = new Error('Unsupported or invalid file format. Only JPEG, PNG, and PDF are allowed.');
    err.status = 415;
    err.code = 'UNSUPPORTED_FILE_TYPE';
    throw err;
  }

  const ext = detectedMimeType === 'image/jpeg' ? 'jpg' : detectedMimeType === 'image/png' ? 'png' : 'pdf';
  const objectKey = `${invitationId}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(objectKey, buffer, {
    contentType: detectedMimeType,
    upsert: false,
    cacheControl: 'no-store',
  });

  if (error) {
    const err = new Error(`Storage upload failed: ${error.message}`);
    err.status = 502;
    err.code = 'STORAGE_UPLOAD_FAILED';
    throw err;
  }

  return {
    storageObjectKey: objectKey,
    originalFilename: sanitizeOriginalFilename(originalFilename),
    detectedMimeType,
    fileSize: buffer.length,
  };
}

export async function deletePrivateAssessmentFile(storageObjectKey) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase.storage.from(BUCKET).remove([storageObjectKey]);
  return !error;
}

export async function createSignedAssessmentFileUrl(storageObjectKey, expiresInSeconds = 120) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const err = new Error('Private medical file storage is not configured.');
    err.status = 503;
    err.code = 'STORAGE_UNCONFIGURED';
    throw err;
  }
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(storageObjectKey, expiresInSeconds);
  if (error || !data?.signedUrl) {
    const err = new Error('Unable to generate signed file URL.');
    err.status = 502;
    err.code = 'SIGNED_URL_FAILED';
    throw err;
  }
  return data.signedUrl;
}
