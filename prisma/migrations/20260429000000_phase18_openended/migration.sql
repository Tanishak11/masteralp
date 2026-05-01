-- Phase 18 — Open-Ended Problem Solving (CODE / MATH / PROOF / OPEN_RESPONSE_RUBRIC).
--
-- Adds:
--   * `ExtendedQuestionType` enum — the new question shape layered on top
--     of `QuestionType`. Null on legacy questions; their grading path is
--     unchanged.
--   * `Question.extendedType` + `Question.sandboxConfig` — when set, the
--     answer pipeline routes to the rubric-grading services in
--     src/lib/services/{open-response,code,math,proof}-grading.ts.
--   * `Concept.questionTypeAllowlist` — optional allowlist of question
--     shapes the Examiner is allowed to generate for this concept. Null =
--     all types allowed (default-permissive so existing concepts keep
--     working).
--   * `open_response_grades` table — structured rubric grade per
--     AttemptResponse (1:1).
--   * `sandbox_runs` table — every sandboxed code/math execution.
--   * `LearningEventType` values — SANDBOX_RUN_*, OPEN_RESPONSE_GRADED,
--     RUBRIC_VERIFIER_FLAGGED.
--
-- All additive. Reversible by DROP of new objects + columns.

-- ─── Enum ────────────────────────────────────────────────────────────────
CREATE TYPE "ExtendedQuestionType" AS ENUM (
  'CODE',
  'MATH_DERIVATION',
  'PROOF',
  'OPEN_RESPONSE_RUBRIC'
);

-- ─── Question additions ──────────────────────────────────────────────────
ALTER TABLE "questions"
  ADD COLUMN "extendedType"  "ExtendedQuestionType",
  ADD COLUMN "sandboxConfig" JSONB;

CREATE INDEX "questions_extendedType_idx" ON "questions" ("extendedType");

-- ─── SessionQuestion additions ───────────────────────────────────────────
-- Self-contained copies of questions per session need extendedType +
-- sandboxConfig too so grading can route without a Question lookup.
ALTER TABLE "session_questions"
  ADD COLUMN "extendedType"  "ExtendedQuestionType",
  ADD COLUMN "sandboxConfig" JSONB;

-- ─── Concept additions ───────────────────────────────────────────────────
ALTER TABLE "concepts"
  ADD COLUMN "questionTypeAllowlist" JSONB;

-- ─── open_response_grades ───────────────────────────────────────────────
-- Polymorphic — keyed off either responseId (assessment-attempt path)
-- or sessionQuestionId (study-session path). Exactly one is set per row;
-- enforced at the application layer (CHECK constraint considered but
-- left out so legacy backfill stays lenient).
CREATE TABLE "open_response_grades" (
  "id"                  TEXT PRIMARY KEY,
  "responseId"          TEXT UNIQUE,
  "sessionQuestionId"   TEXT UNIQUE,
  "approachScore"       DOUBLE PRECISION NOT NULL,
  "correctnessScore"    DOUBLE PRECISION NOT NULL,
  "rubricScores"        JSONB NOT NULL,
  "graderModel"         TEXT NOT NULL,
  "graderPromptVersion" TEXT,
  "criticConfidence"    DOUBLE PRECISION NOT NULL,
  "verifierVerdict"     TEXT,
  "humanReviewRequired" BOOLEAN NOT NULL DEFAULT FALSE,
  "artifacts"           JSONB,
  "latencyMs"           INTEGER NOT NULL,
  "costUsd"             DOUBLE PRECISION,
  "createdAt"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "open_response_grades_responseId_fkey"
    FOREIGN KEY ("responseId")
    REFERENCES "attempt_responses"("id")
    ON DELETE CASCADE,
  CONSTRAINT "open_response_grades_sessionQuestionId_fkey"
    FOREIGN KEY ("sessionQuestionId")
    REFERENCES "session_questions"("id")
    ON DELETE CASCADE
);

CREATE INDEX "open_response_grades_humanReviewRequired_idx"
  ON "open_response_grades" ("humanReviewRequired")
  WHERE "humanReviewRequired" = TRUE;

CREATE INDEX "open_response_grades_createdAt_idx"
  ON "open_response_grades" ("createdAt");

-- ─── sandbox_runs ────────────────────────────────────────────────────────
CREATE TABLE "sandbox_runs" (
  "id"            TEXT PRIMARY KEY,
  "userId"        TEXT NOT NULL,
  "courseId"      TEXT,
  "responseId"    TEXT,
  "language"      TEXT NOT NULL,
  "sourceHash"    TEXT NOT NULL,
  "testCasesHash" TEXT,
  "status"        TEXT NOT NULL,
  "stdoutPreview" TEXT,
  "stderrPreview" TEXT,
  "testResults"   JSONB,
  "runtimeMs"     INTEGER,
  "costUsd"       DOUBLE PRECISION,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "sandbox_runs_userId_fkey"
    FOREIGN KEY ("userId")
    REFERENCES "users"("id")
    ON DELETE CASCADE,
  CONSTRAINT "sandbox_runs_responseId_fkey"
    FOREIGN KEY ("responseId")
    REFERENCES "attempt_responses"("id")
    ON DELETE SET NULL
);

CREATE INDEX "sandbox_runs_userId_createdAt_idx"
  ON "sandbox_runs" ("userId", "createdAt" DESC);
CREATE INDEX "sandbox_runs_status_idx" ON "sandbox_runs" ("status");
CREATE INDEX "sandbox_runs_sourceHash_idx" ON "sandbox_runs" ("sourceHash");

-- ─── LearningEventType additions (extend, never remove) ──────────────────
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'SANDBOX_RUN_STARTED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'SANDBOX_RUN_COMPLETED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'OPEN_RESPONSE_GRADED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'RUBRIC_VERIFIER_FLAGGED';
