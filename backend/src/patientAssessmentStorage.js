import crypto from 'node:crypto';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const BUCKET = process.env.PATIENT_ASSESSMENT_STORAGE_BUCKET || 'patient-assessment-private';
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function getSigningSecret() {
  return process.env.AUTH_SECRET || process.env.JWT_SECRET || process.env.META_APP_SECRET || 'rw-patient-file-fallback-secret';
}

function signPrivateFileParams(key, exp) {
  return crypto.createHmac('sha256', getSigningSecret()).update(`${key}:${exp}`).digest('hex');
}

export function verifySignedPrivateFileParams(key, exp, sig) {
  if (!key || !exp || !sig) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || Date.now() > expNum) return false;
  const expected = signPrivateFileParams(key, String(exp));
  const a = Buffer.from(String(sig), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function getSupabaseAdmin(prisma) {
  let url = process.env.SUPABASE_URL;
  let key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if ((!url || !key) && prisma?.$queryRawUnsafe) {
    try {
      const urlRow = await prisma.$queryRawUnsafe(`SELECT value FROM public.system_settings WHERE key = 'SUPABASE_URL' LIMIT 1;`);
      const keyRow = await prisma.$queryRawUnsafe(`SELECT value FROM public.system_settings WHERE key = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;`);
      if (urlRow?.[0]?.value && keyRow?.[0]?.value) {
        url = urlRow[0].value;
        key = keyRow[0].value;
      }
    } catch {}
  }
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function savePrivateFileToDb(prisma, storageKey, mimeType, buffer) {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.patient_assessment_file_blobs (
      storage_key TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await prisma.$executeRawUnsafe(
    `INSERT INTO public.patient_assessment_file_blobs (storage_key, mime_type, data)
     VALUES ($1, $2, $3)
     ON CONFLICT (storage_key) DO UPDATE SET mime_type = EXCLUDED.mime_type, data = EXCLUDED.data;`,
    storageKey,
    mimeType,
    buffer
  );
}

export async function readPrivateFileFromDb(storageObjectKey, prisma) {
  if (!prisma?.$queryRawUnsafe) return null;
  const rows = await prisma.$queryRawUnsafe(
    `SELECT mime_type, data FROM public.patient_assessment_file_blobs WHERE storage_key = $1 LIMIT 1;`,
    storageObjectKey
  );
  if (!rows?.[0]) return null;
  return {
    mimeType: rows[0].mime_type || 'application/octet-stream',
    buffer: Buffer.isBuffer(rows[0].data) ? rows[0].data : Buffer.from(rows[0].data),
  };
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

export async function uploadPrivateAssessmentFile(invitationId, originalFilename, buffer, prisma = null) {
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

  const supabase = await getSupabaseAdmin(prisma);
  if (supabase) {
    let { error } = await supabase.storage.from(BUCKET).upload(objectKey, buffer, {
      contentType: detectedMimeType,
      upsert: false,
      cacheControl: 'no-store',
    });
    if (error && /bucket not found|does not exist/i.test(error.message || '')) {
      await supabase.storage.createBucket(BUCKET, { public: false }).catch(() => null);
      ({ error } = await supabase.storage.from(BUCKET).upload(objectKey, buffer, {
        contentType: detectedMimeType,
        upsert: false,
        cacheControl: 'no-store',
      }));
    }
    if (!error) {
      return {
        storageObjectKey: objectKey,
        originalFilename: sanitizeOriginalFilename(originalFilename),
        detectedMimeType,
        fileSize: buffer.length,
      };
    }
    if (!prisma) {
      const err = new Error(`Storage upload failed: ${error.message}`);
      err.status = 502;
      err.code = 'STORAGE_UPLOAD_FAILED';
      throw err;
    }
  }

  if (!prisma) {
    const err = new Error('Private medical file storage is not configured.');
    err.status = 503;
    err.code = 'STORAGE_UNCONFIGURED';
    throw err;
  }

  const pgKey = `pg:${objectKey}`;
  await savePrivateFileToDb(prisma, pgKey, detectedMimeType, buffer);

  return {
    storageObjectKey: pgKey,
    originalFilename: sanitizeOriginalFilename(originalFilename),
    detectedMimeType,
    fileSize: buffer.length,
  };
}

export async function deletePrivateAssessmentFile(storageObjectKey, prisma = null) {
  if (String(storageObjectKey || '').startsWith('pg:')) {
    if (!prisma?.$executeRawUnsafe) return false;
    await prisma.$executeRawUnsafe(`DELETE FROM public.patient_assessment_file_blobs WHERE storage_key = $1;`, storageObjectKey).catch(() => null);
    return true;
  }
  const supabase = await getSupabaseAdmin(prisma);
  if (!supabase) return false;
  const { error } = await supabase.storage.from(BUCKET).remove([storageObjectKey]);
  return !error;
}

export async function createSignedAssessmentFileUrl(storageObjectKey, expiresInSeconds = 120, { prisma = null, baseUrl = '' } = {}) {
  if (String(storageObjectKey || '').startsWith('pg:')) {
    const exp = String(Date.now() + expiresInSeconds * 1000);
    const sig = signPrivateFileParams(storageObjectKey, exp);
    return `${baseUrl}/api/patient-assessment/private-file?key=${encodeURIComponent(storageObjectKey)}&exp=${exp}&sig=${sig}`;
  }
  const supabase = await getSupabaseAdmin(prisma);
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
