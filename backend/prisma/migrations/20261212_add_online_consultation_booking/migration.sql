-- Safe additive migration for Online Consultation Booking System
ALTER TABLE "appointments"
  ADD COLUMN IF NOT EXISTS "booking_reference" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "booking_source" VARCHAR(30),
  ADD COLUMN IF NOT EXISTS "public_booking_token_hash" VARCHAR(128),
  ADD COLUMN IF NOT EXISTS "public_booking_token_expires_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "public_booking_token_revoked_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pending_expires_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "notification_status" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "notification_error" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "appointments_booking_reference_key"
  ON "appointments"("booking_reference")
  WHERE "booking_reference" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "online_consultation_settings" (
  "id" VARCHAR(50) NOT NULL DEFAULT 'default',
  "workspace_id" VARCHAR(50) NOT NULL DEFAULT 'default',
  "working_days" JSONB NOT NULL DEFAULT '[1,2,3,4,5,6,0]',
  "start_time" VARCHAR(10) NOT NULL DEFAULT '16:30',
  "end_time" VARCHAR(10) NOT NULL DEFAULT '18:30',
  "slot_duration_minutes" INTEGER NOT NULL DEFAULT 20,
  "max_capacity_per_slot" INTEGER NOT NULL DEFAULT 1,
  "timezone" VARCHAR(60) NOT NULL DEFAULT 'Asia/Colombo',
  "auto_confirm" BOOLEAN NOT NULL DEFAULT false,
  "pending_expiry_minutes" INTEGER NOT NULL DEFAULT 30,
  "reminder_minutes_before" INTEGER NOT NULL DEFAULT 60,
  "default_branch_id" VARCHAR(50),
  "default_doctor_id" VARCHAR(50),
  "default_treatment_id" VARCHAR(50),
  "sessions" JSONB,
  "updated_by_id" VARCHAR(50),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "online_consultation_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "online_consultation_settings_workspace_id_key"
  ON "online_consultation_settings"("workspace_id");

CREATE TABLE IF NOT EXISTS "online_consultation_exceptions" (
  "id" VARCHAR(50) NOT NULL,
  "workspace_id" VARCHAR(50) NOT NULL DEFAULT 'default',
  "date" VARCHAR(20) NOT NULL,
  "type" VARCHAR(30) NOT NULL,
  "start_time" VARCHAR(10),
  "end_time" VARCHAR(10),
  "reason" VARCHAR(255),
  "created_by_id" VARCHAR(50),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "online_consultation_exceptions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "online_consultation_exceptions_workspace_id_date_idx"
  ON "online_consultation_exceptions"("workspace_id", "date");
