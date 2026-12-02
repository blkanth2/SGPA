-- =====================================================================
-- JNTU SGPA & CGPA Calculator — Database Schema (PostgreSQL)
-- Designed so grading regulations (R16, R19, R20, R23, R24, R25, future regs...)
-- are DATA, not code. Adding a new regulation = inserting rows, never
-- touching the calculation engine.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- for gen_random_uuid()

-- ---------------------------------------------------------------------
-- REGULATIONS  (R16 / R19 / R20 / R23 / R24 / R25 / future — fully data driven)
-- Created first: users references regulations.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS regulations (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code              VARCHAR(20) NOT NULL UNIQUE,   -- e.g. 'R20'
    display_name      VARCHAR(120) NOT NULL,          -- e.g. 'JNTU Regulation R20'
    total_semesters   SMALLINT NOT NULL DEFAULT 8,
    cgpa_formula      VARCHAR(20) NOT NULL DEFAULT 'credit_weighted'
                        CHECK (cgpa_formula IN ('credit_weighted','sgpa_average')),
    percentage_formula VARCHAR(40) NOT NULL DEFAULT 'cgpa_minus_0_75_times_10',
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    notes             TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Grade letter -> grade point mapping, per regulation.
-- This is what makes R16 vs R20 vs a brand-new R2x regulation just data.
CREATE TABLE IF NOT EXISTS regulation_grade_scale (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    regulation_id     UUID NOT NULL REFERENCES regulations(id) ON DELETE CASCADE,
    grade_letter      VARCHAR(20) NOT NULL,
    grade_point       NUMERIC(4,2) NOT NULL,
    display_order     SMALLINT NOT NULL DEFAULT 0,
    is_passing        BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (regulation_id, grade_letter)
);

-- Optional: how many semesters a regulation groups per year, labels etc.
CREATE TABLE IF NOT EXISTS regulation_semesters (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    regulation_id     UUID NOT NULL REFERENCES regulations(id) ON DELETE CASCADE,
    semester_number   SMALLINT NOT NULL,
    label             VARCHAR(60) NOT NULL, -- e.g. 'I Year I Semester'
    UNIQUE (regulation_id, semester_number)
);

-- ---------------------------------------------------------------------
-- USERS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roll_number       VARCHAR(20) NOT NULL UNIQUE,
    full_name         VARCHAR(120) NOT NULL,
    email             VARCHAR(160) NOT NULL UNIQUE,
    password_hash     TEXT NOT NULL,
    college_name      VARCHAR(160),
    branch            VARCHAR(120),
    admission_year    SMALLINT,
    regulation_id     UUID REFERENCES regulations(id),  -- default/home regulation, changeable per record
    photo_url         TEXT,
    cgpa_method       VARCHAR(20) NOT NULL DEFAULT 'credit_weighted'
                        CHECK (cgpa_method IN ('credit_weighted','sgpa_average')),
    is_admin          BOOLEAN NOT NULL DEFAULT FALSE,
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    failed_login_count SMALLINT NOT NULL DEFAULT 0,
    locked_until      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- SEMESTER RECORDS  (one saved semester result per user)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS semester_records (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    regulation_id     UUID NOT NULL REFERENCES regulations(id),
    semester_number   SMALLINT NOT NULL,
    semester_label    VARCHAR(60),
    sgpa              NUMERIC(5,3) NOT NULL,
    total_credits     NUMERIC(6,2) NOT NULL,
    earned_credits    NUMERIC(6,2) NOT NULL,
    academic_year     VARCHAR(20),           -- e.g. '2023-2024'
    verification_code VARCHAR(20) NOT NULL UNIQUE, -- printed on the PDF grade card
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, semester_number, regulation_id)
);

CREATE TABLE IF NOT EXISTS semester_subjects (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    semester_record_id UUID NOT NULL REFERENCES semester_records(id) ON DELETE CASCADE,
    subject_code      VARCHAR(30),
    subject_name      VARCHAR(160) NOT NULL,
    credits           NUMERIC(4,2) NOT NULL,
    grade_letter      VARCHAR(20) NOT NULL,
    grade_point       NUMERIC(4,2) NOT NULL,
    display_order     SMALLINT NOT NULL DEFAULT 0
);

ALTER TABLE regulation_grade_scale
    ALTER COLUMN grade_letter TYPE VARCHAR(20);
ALTER TABLE semester_subjects
    ALTER COLUMN grade_letter TYPE VARCHAR(20);

-- ---------------------------------------------------------------------
-- STUDY NOTES (admin-uploaded subject resources)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS study_notes (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    regulation_id     UUID NOT NULL REFERENCES regulations(id) ON DELETE RESTRICT,
    subject_code      VARCHAR(30),
    subject_name      VARCHAR(160) NOT NULL,
    title             VARCHAR(160) NOT NULL,
    description       VARCHAR(500),
    original_filename VARCHAR(255) NOT NULL,
    stored_filename   VARCHAR(255) NOT NULL UNIQUE,
    mime_type         VARCHAR(120) NOT NULL
                        CHECK (mime_type IN (
                            'application/pdf',
                            'application/msword',
                            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                        )),
    file_size         BIGINT NOT NULL CHECK (file_size > 0),
    resource_type     VARCHAR(24) NOT NULL DEFAULT 'notes'
                        CHECK (resource_type IN ('notes', 'question_paper')),
    semester_number   SMALLINT CHECK (semester_number BETWEEN 1 AND 12),
    exam_session      VARCHAR(80),
    uploaded_by       UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE study_notes
    ADD COLUMN IF NOT EXISTS resource_type VARCHAR(24) NOT NULL DEFAULT 'notes'
        CHECK (resource_type IN ('notes', 'question_paper'));
ALTER TABLE study_notes
    ADD COLUMN IF NOT EXISTS semester_number SMALLINT
        CHECK (semester_number BETWEEN 1 AND 12);
ALTER TABLE study_notes
    ADD COLUMN IF NOT EXISTS exam_session VARCHAR(80);

-- ---------------------------------------------------------------------
-- REFRESH SESSIONS (secure, non-OTP auth — rotating refresh tokens)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS refresh_sessions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash        TEXT NOT NULL,
    user_agent        TEXT,
    ip_address        VARCHAR(64),
    expires_at        TIMESTAMPTZ NOT NULL,
    revoked_at        TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_semester_records_user ON semester_records(user_id);
CREATE INDEX IF NOT EXISTS idx_semester_subjects_record ON semester_subjects(semester_record_id);
CREATE INDEX IF NOT EXISTS idx_study_notes_regulation_subject
    ON study_notes (regulation_id, lower(subject_name));
CREATE INDEX IF NOT EXISTS idx_study_notes_type_regulation_semester
    ON study_notes (resource_type, regulation_id, semester_number);
CREATE INDEX IF NOT EXISTS idx_refresh_sessions_user ON refresh_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_users_roll_number ON users(roll_number);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- ---------------------------------------------------------------------
-- ADMIN AUDIT EVENTS
-- Keep identity snapshots so the activity remains readable if an account
-- is later removed. This table is only exposed through admin-protected APIs.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_audit_events (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_name        VARCHAR(120) NOT NULL,
    actor_email       VARCHAR(160) NOT NULL,
    actor_roll_number VARCHAR(20) NOT NULL,
    event_type        VARCHAR(40) NOT NULL
                        CHECK (event_type IN (
                            'registered',
                            'login',
                            'semester_saved',
                            'semester_deleted',
                            'gradecard_download',
                            'resource_download'
                        )),
    summary           VARCHAR(500) NOT NULL,
    occurred_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_events_time
    ON admin_audit_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_events_actor_type
    ON admin_audit_events (actor_user_id, event_type, occurred_at DESC);

-- ---------------------------------------------------------------------
-- PASSWORD RESET TOKENS  (short-lived one-use tokens for password resets)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash        TEXT NOT NULL UNIQUE,
    expires_at        TIMESTAMPTZ NOT NULL,
    used_at           TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id);
