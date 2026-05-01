-- Phase 13 — Class Brain: cohort intelligence dashboard for professors.
--
-- Adds:
--   * `cohort_snapshots` — one row per (courseId, capturedAt) holding the
--     rendered Class Brain payload (misconception clusters, predicted
--     score distribution, concepts at risk, suggested interventions).
--     Daily cron + manual refresh write here.
--   * 3 LearningEventType values for cohort regeneration, deanonymize
--     audit, and the post-grading errorType classifier.
--
-- All additive. Reversible by DROP of new objects + columns.

CREATE TABLE "cohort_snapshots" (
  "id"               TEXT PRIMARY KEY,
  "courseId"         TEXT NOT NULL,
  "capturedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "generatorVersion" TEXT NOT NULL,
  "payload"          JSONB NOT NULL,
  "studentN"         INTEGER NOT NULL,
  "latencyMs"        INTEGER NOT NULL,
  "costUsd"          DOUBLE PRECISION,

  CONSTRAINT "cohort_snapshots_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE
);

CREATE INDEX "cohort_snapshots_courseId_capturedAt_idx"
  ON "cohort_snapshots" ("courseId", "capturedAt" DESC);

ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'COHORT_SNAPSHOT_GENERATED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'PROFESSOR_DEANONYMIZED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'ERROR_TYPE_CLASSIFIED';
