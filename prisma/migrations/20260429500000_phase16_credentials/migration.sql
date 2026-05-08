-- Phase 16 — Verifiable Mastery Credentials.
--
-- Adds:
--   * `mastery_credentials` — per-(student, universalConcept, level) signed
--     credential. The unique index on the triple is intentional —
--     re-issuing the same level returns the existing row (idempotent
--     issuance). Higher levels for the same concept get separate rows.
--   * `credential_verification_logs` — audit trail per verifier visit.
--     ipHash is sha256(ip + ATLAS_VERIFY_SALT) so we can dedupe by
--     visitor without storing raw IPs.
--   * `User.handle` (nullable, unique partial index) — the public
--     portfolio slug `/u/<handle>`. Existing users have null handle and
--     are unaffected; setting requires `[a-z0-9-]{3,30}` validated at
--     the API layer.
--   * 4 LearningEventType values for the issue / revoke / verify / set-handle
--     audit trail.
--
-- All additive. Reversible by DROP + ALTER TABLE … DROP COLUMN.

CREATE TABLE "mastery_credentials" (
  "id"                   TEXT PRIMARY KEY,
  "studentId"            TEXT NOT NULL,
  "universalConceptId"   TEXT NOT NULL,
  "level"                INTEGER NOT NULL,
  "evidenceMerkleRoot"   TEXT NOT NULL,
  "evidence"             JSONB NOT NULL,
  "algorithmicSignature" TEXT NOT NULL,
  "signingKeyId"         TEXT NOT NULL,
  "professorSignature"   TEXT,
  "professorId"          TEXT,
  "issuedAt"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt"            TIMESTAMP(3),
  "revocationReason"     TEXT,

  CONSTRAINT "mastery_credentials_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "mastery_credentials_universalConceptId_fkey"
    FOREIGN KEY ("universalConceptId") REFERENCES "universal_concepts"("id") ON DELETE CASCADE,
  CONSTRAINT "mastery_credentials_professorId_fkey"
    FOREIGN KEY ("professorId") REFERENCES "users"("id") ON DELETE SET NULL
);

CREATE UNIQUE INDEX "mastery_credentials_student_universal_level_key"
  ON "mastery_credentials" ("studentId", "universalConceptId", "level");
CREATE INDEX "mastery_credentials_studentId_issuedAt_idx"
  ON "mastery_credentials" ("studentId", "issuedAt" DESC);
CREATE INDEX "mastery_credentials_universalConceptId_idx"
  ON "mastery_credentials" ("universalConceptId");

CREATE TABLE "credential_verification_logs" (
  "id"            TEXT PRIMARY KEY,
  "credentialId"  TEXT NOT NULL,
  "verifierIdent" TEXT,
  "ipHash"        TEXT NOT NULL,
  "userAgent"     TEXT,
  "verifiedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "credential_verification_logs_credentialId_fkey"
    FOREIGN KEY ("credentialId") REFERENCES "mastery_credentials"("id") ON DELETE CASCADE
);

CREATE INDEX "credential_verification_logs_credentialId_verifiedAt_idx"
  ON "credential_verification_logs" ("credentialId", "verifiedAt" DESC);

ALTER TABLE "users" ADD COLUMN "handle" TEXT;
CREATE UNIQUE INDEX "users_handle_key" ON "users" ("handle") WHERE "handle" IS NOT NULL;

ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'CREDENTIAL_ISSUED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'CREDENTIAL_REVOKED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'CREDENTIAL_VERIFIED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'PORTFOLIO_HANDLE_SET';
