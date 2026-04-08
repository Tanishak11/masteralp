-- Adaptive learning foundation: misconception taxonomy (#2),
-- prerequisite graph (#6), and the schema fields needed by per-error
-- practice targeting (#3). Idempotent so it's safe to re-apply on
-- environments that already have partial state.

-- ── ErrorType enum ──────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE "ErrorType" AS ENUM (
    'CONCEPTUAL',
    'PROCEDURAL',
    'COMPUTATIONAL',
    'CARELESS',
    'TERMINOLOGY',
    'PREREQUISITE',
    'UNCATEGORISED'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ── attempt_responses: error analysis fields ──────────────────────────────
ALTER TABLE "attempt_responses" ADD COLUMN IF NOT EXISTS "errorType"       "ErrorType";
ALTER TABLE "attempt_responses" ADD COLUMN IF NOT EXISTS "errorTag"        TEXT;
ALTER TABLE "attempt_responses" ADD COLUMN IF NOT EXISTS "errorAnalyzedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "attempt_responses_errorType_idx" ON "attempt_responses"("errorType");

-- ── practice_responses: error analysis fields ─────────────────────────────
ALTER TABLE "practice_responses" ADD COLUMN IF NOT EXISTS "errorType" "ErrorType";
ALTER TABLE "practice_responses" ADD COLUMN IF NOT EXISTS "errorTag"  TEXT;
CREATE INDEX IF NOT EXISTS "practice_responses_studentId_errorType_idx"
  ON "practice_responses"("studentId", "errorType");

-- ── concept_prerequisites: dependency graph for pedagogical sequencing ────
CREATE TABLE IF NOT EXISTS "concept_prerequisites" (
  "id"             TEXT NOT NULL,
  "dependentId"    TEXT NOT NULL,
  "prerequisiteId" TEXT NOT NULL,
  "strength"       DOUBLE PRECISION NOT NULL DEFAULT 0.7,
  "rationale"      TEXT,
  "source"         TEXT NOT NULL DEFAULT 'manual',
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "concept_prerequisites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "concept_prerequisites_dependentId_prerequisiteId_key"
  ON "concept_prerequisites"("dependentId", "prerequisiteId");

CREATE INDEX IF NOT EXISTS "concept_prerequisites_prerequisiteId_idx"
  ON "concept_prerequisites"("prerequisiteId");

-- Foreign keys (deferred so re-applies on existing data don't cascade-delete)
DO $$ BEGIN
  ALTER TABLE "concept_prerequisites"
    ADD CONSTRAINT "concept_prerequisites_dependentId_fkey"
    FOREIGN KEY ("dependentId") REFERENCES "concepts"("id") ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "concept_prerequisites"
    ADD CONSTRAINT "concept_prerequisites_prerequisiteId_fkey"
    FOREIGN KEY ("prerequisiteId") REFERENCES "concepts"("id") ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
