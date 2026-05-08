-- Phase 9 — IRT Adaptive Testing.
--
-- Three additions, all backward-compatible:
--   * questions:               IRT calibration columns. Null until the
--                              question crosses IRT_MIN_RESPONSES (=30);
--                              before that, callers fall back to canned
--                              priors keyed off `difficulty`.
--   * adaptive_tests:          one row per test session. Items served +
--                              ability trajectory live in itemsServed
--                              (JSONB) so we can replay the run.
--   * SessionDirectorPhase:    new enum value ADAPTIVE_BOSS routes the
--                              session-loop into the adaptive runner
--                              instead of the static BOSS check.

-- 1. Question IRT calibration columns
ALTER TABLE "questions"
  ADD COLUMN "irtDifficulty"     DOUBLE PRECISION,
  ADD COLUMN "irtDiscrimination" DOUBLE PRECISION,
  ADD COLUMN "irtCalibrationN"   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastCalibratedAt"  TIMESTAMP(3);

CREATE INDEX "questions_lastCalibratedAt_idx" ON "questions"("lastCalibratedAt");

-- 2. AdaptiveTest enum + table
CREATE TYPE "AdaptiveTestStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ABORTED');

CREATE TABLE "adaptive_tests" (
    "id"                   TEXT                 NOT NULL,
    "studentId"            TEXT                 NOT NULL,
    "courseId"             TEXT                 NOT NULL,
    "conceptId"            TEXT                 NOT NULL,
    "sessionId"            TEXT,
    "abilityInit"          DOUBLE PRECISION     NOT NULL,
    "abilityFinal"         DOUBLE PRECISION,
    "abilityFinalSE"       DOUBLE PRECISION,
    "itemsServed"          JSONB                NOT NULL DEFAULT '[]'::jsonb,
    "outstandingQuestionId" TEXT,
    "status"               "AdaptiveTestStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt"            TIMESTAMP(3)         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt"          TIMESTAMP(3),

    CONSTRAINT "adaptive_tests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "adaptive_tests_studentId_courseId_idx"
  ON "adaptive_tests"("studentId", "courseId");
CREATE INDEX "adaptive_tests_sessionId_idx"
  ON "adaptive_tests"("sessionId");
CREATE INDEX "adaptive_tests_status_startedAt_idx"
  ON "adaptive_tests"("status", "startedAt");

ALTER TABLE "adaptive_tests"
  ADD CONSTRAINT "adaptive_tests_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "adaptive_tests"
  ADD CONSTRAINT "adaptive_tests_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "adaptive_tests"
  ADD CONSTRAINT "adaptive_tests_conceptId_fkey"
  FOREIGN KEY ("conceptId") REFERENCES "concepts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. SessionDirectorPhase ADAPTIVE_BOSS
ALTER TYPE "SessionDirectorPhase" ADD VALUE IF NOT EXISTS 'ADAPTIVE_BOSS';
