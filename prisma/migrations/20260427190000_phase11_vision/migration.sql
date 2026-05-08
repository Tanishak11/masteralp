-- Phase 11 — Vision Tutor.
--
-- Persists the line-by-line diagnostic output for a photographed
-- piece of student work. WORK_ANALYSIS_SUBMITTED already exists
-- (added in Phase 1); we add WORK_ANALYSIS_COMPLETED for the
-- post-analysis Director tick.

CREATE TYPE "WorkAnalysisMode" AS ENUM (
  'DIAGNOSE',
  'TRANSCRIBE',
  'GRADE'
);

CREATE TABLE "work_analyses" (
    "id"                TEXT             NOT NULL,
    "studentId"         TEXT             NOT NULL,
    "courseId"          TEXT             NOT NULL,
    "sessionId"         TEXT,
    "attemptResponseId" TEXT,
    "imageUrl"          TEXT             NOT NULL,
    "mode"              "WorkAnalysisMode" NOT NULL,
    "taskDescription"   TEXT,
    "conceptHintId"     TEXT,
    "output"            JSONB            NOT NULL,
    "costUsd"           DECIMAL(10,6)    NOT NULL DEFAULT 0,
    "createdAt"         TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_analyses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "work_analyses_studentId_courseId_idx"
  ON "work_analyses"("studentId", "courseId");
CREATE INDEX "work_analyses_attemptResponseId_idx"
  ON "work_analyses"("attemptResponseId");
CREATE INDEX "work_analyses_sessionId_idx"
  ON "work_analyses"("sessionId");
CREATE INDEX "work_analyses_createdAt_idx"
  ON "work_analyses"("createdAt");

ALTER TABLE "work_analyses"
  ADD CONSTRAINT "work_analyses_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "work_analyses"
  ADD CONSTRAINT "work_analyses_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "work_analyses"
  ADD CONSTRAINT "work_analyses_conceptHintId_fkey"
  FOREIGN KEY ("conceptHintId") REFERENCES "concepts"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'WORK_ANALYSIS_COMPLETED';
