-- Phase 12c (sub-PR 3a) — Phase-decision policy logging + override seam.
--
-- Adds two tables:
--   * phase_policy_versions       — versioned policy artifacts (ONNX model
--                                   pointer + metadata). Empty on day one;
--                                   the d3rlpy trainer + live override land
--                                   in PR-3b once ~10K decisions accumulate.
--   * phase_decision_outcomes     — every Tactician phase choice, joined to
--                                   the next 24h of student behavior by the
--                                   nightly outcome-joiner cron. Becomes the
--                                   training corpus for the future RL policy.
--
-- Adds two LearningEventType enum values for audit.

CREATE TABLE "phase_policy_versions" (
  "id"          TEXT PRIMARY KEY,
  "version"     INTEGER NOT NULL,
  "policyJson"  JSONB NOT NULL,
  "evalScore"   DOUBLE PRECISION,
  "promotedAt"  TIMESTAMP(3),
  "promotedBy"  TEXT,
  "retiredAt"   TIMESTAMP(3),
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notes"       TEXT
);
CREATE UNIQUE INDEX "phase_policy_versions_version_unique"
  ON "phase_policy_versions" ("version");
CREATE UNIQUE INDEX "phase_policy_versions_active_unique"
  ON "phase_policy_versions" ("promotedAt")
  WHERE "promotedAt" IS NOT NULL AND "retiredAt" IS NULL;
CREATE INDEX "phase_policy_versions_promotedAt_idx"
  ON "phase_policy_versions" ("promotedAt" DESC);

CREATE TABLE "phase_decision_outcomes" (
  "id"                    TEXT PRIMARY KEY,
  "decisionAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "studentId"             TEXT NOT NULL,
  "courseId"              TEXT NOT NULL,
  "conceptId"             TEXT,
  "directorTickId"        TEXT,
  "stateFingerprint"      JSONB NOT NULL,
  "chosenPhase"           TEXT NOT NULL,
  "tacticianConfidence"   DOUBLE PRECISION,
  "policyVersion"         INTEGER,
  "policyOverrideApplied" BOOLEAN NOT NULL DEFAULT FALSE,
  "outcomePayload"        JSONB,
  "masteredWithinHours"   DOUBLE PRECISION,
  "outcomeJoinedAt"       TIMESTAMP(3),
  CONSTRAINT "phase_decision_outcomes_student_fk"
    FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "phase_decision_outcomes_course_fk"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE
);
CREATE INDEX "phase_decision_outcomes_student_course_idx"
  ON "phase_decision_outcomes" ("studentId", "courseId", "decisionAt");
CREATE INDEX "phase_decision_outcomes_unjoined_idx"
  ON "phase_decision_outcomes" ("decisionAt")
  WHERE "outcomeJoinedAt" IS NULL;
CREATE INDEX "phase_decision_outcomes_concept_idx"
  ON "phase_decision_outcomes" ("conceptId", "decisionAt");

ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'PHASE_POLICY_PROMOTED';
ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'PHASE_DECISION_LOGGED';
