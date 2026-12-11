CREATE TABLE IF NOT EXISTS "patient_assessment_invitations" (
  "id" VARCHAR(50) NOT NULL,
  "token_hash" VARCHAR(128) NOT NULL,
  "customer_id" VARCHAR(50),
  "patient_name" VARCHAR(255) NOT NULL,
  "registered_phone" VARCHAR(50) NOT NULL,
  "branch" VARCHAR(80) DEFAULT 'Colombo',
  "created_by" VARCHAR(50) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "verified_at" TIMESTAMP(3),
  "submitted_at" TIMESTAMP(3),
  "revoked_at" TIMESTAMP(3),
  "status" VARCHAR(30) NOT NULL DEFAULT 'CREATED',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patient_assessment_invitations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "patient_assessment_invitations_token_hash_key" ON "patient_assessment_invitations"("token_hash");
CREATE INDEX IF NOT EXISTS "patient_assessment_invitations_status_idx" ON "patient_assessment_invitations"("status");
CREATE INDEX IF NOT EXISTS "patient_assessment_invitations_expires_at_idx" ON "patient_assessment_invitations"("expires_at");
CREATE INDEX IF NOT EXISTS "patient_assessment_invitations_created_by_idx" ON "patient_assessment_invitations"("created_by");

CREATE TABLE IF NOT EXISTS "patient_assessment_submissions" (
  "id" VARCHAR(50) NOT NULL,
  "invitation_id" VARCHAR(50) NOT NULL,
  "clinical_record_id" VARCHAR(50),
  "patient_name" VARCHAR(255) NOT NULL,
  "contact_number" VARCHAR(50) NOT NULL,
  "email" VARCHAR(255),
  "date_of_birth" VARCHAR(30),
  "age" INTEGER,
  "sex" VARCHAR(40),
  "address" TEXT,
  "branch" VARCHAR(80),
  "requested_services" JSONB NOT NULL DEFAULT '[]',
  "concerns" TEXT,
  "medical_history" JSONB NOT NULL DEFAULT '{}',
  "current_medications" JSONB NOT NULL DEFAULT '[]',
  "allergies" JSONB NOT NULL DEFAULT '[]',
  "consent" JSONB NOT NULL DEFAULT '{}',
  "internal_notes" JSONB NOT NULL DEFAULT '[]',
  "assigned_coordinator" VARCHAR(50),
  "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "review_status" VARCHAR(50) NOT NULL DEFAULT 'SUBMITTED_BY_PATIENT',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patient_assessment_submissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_assessment_submissions_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "patient_assessment_invitations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "patient_assessment_submissions_invitation_id_key" ON "patient_assessment_submissions"("invitation_id");
CREATE INDEX IF NOT EXISTS "patient_assessment_submissions_review_status_idx" ON "patient_assessment_submissions"("review_status");
CREATE INDEX IF NOT EXISTS "patient_assessment_submissions_assigned_coordinator_idx" ON "patient_assessment_submissions"("assigned_coordinator");

CREATE TABLE IF NOT EXISTS "patient_assessment_files" (
  "id" VARCHAR(50) NOT NULL,
  "submission_id" VARCHAR(50),
  "invitation_id" VARCHAR(50) NOT NULL,
  "storage_object_key" VARCHAR(500) NOT NULL,
  "original_filename" VARCHAR(255) NOT NULL,
  "detected_mime_type" VARCHAR(100) NOT NULL,
  "file_size" INTEGER NOT NULL,
  "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patient_assessment_files_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_assessment_files_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "patient_assessment_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "patient_assessment_files_storage_object_key_key" ON "patient_assessment_files"("storage_object_key");
CREATE INDEX IF NOT EXISTS "patient_assessment_files_invitation_id_idx" ON "patient_assessment_files"("invitation_id");
CREATE INDEX IF NOT EXISTS "patient_assessment_files_submission_id_idx" ON "patient_assessment_files"("submission_id");

CREATE TABLE IF NOT EXISTS "patient_assessment_sessions" (
  "id" VARCHAR(50) NOT NULL,
  "invitation_id" VARCHAR(50) NOT NULL,
  "session_token_hash" VARCHAR(128) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patient_assessment_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_assessment_sessions_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "patient_assessment_invitations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "patient_assessment_sessions_session_token_hash_key" ON "patient_assessment_sessions"("session_token_hash");
CREATE INDEX IF NOT EXISTS "patient_assessment_sessions_invitation_id_idx" ON "patient_assessment_sessions"("invitation_id");
CREATE INDEX IF NOT EXISTS "patient_assessment_sessions_expires_at_idx" ON "patient_assessment_sessions"("expires_at");

CREATE TABLE IF NOT EXISTS "patient_assessment_audits" (
  "id" VARCHAR(50) NOT NULL,
  "actor_id" VARCHAR(50),
  "invitation_id" VARCHAR(50),
  "submission_id" VARCHAR(50),
  "action" VARCHAR(100) NOT NULL,
  "outcome" VARCHAR(30) NOT NULL,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patient_assessment_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_assessment_audits_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "patient_assessment_invitations"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "patient_assessment_audits_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "patient_assessment_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "patient_assessment_audits_invitation_id_idx" ON "patient_assessment_audits"("invitation_id");
CREATE INDEX IF NOT EXISTS "patient_assessment_audits_submission_id_idx" ON "patient_assessment_audits"("submission_id");
CREATE INDEX IF NOT EXISTS "patient_assessment_audits_action_idx" ON "patient_assessment_audits"("action");
