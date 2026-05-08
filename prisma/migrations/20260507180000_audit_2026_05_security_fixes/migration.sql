-- 2026-05 audit security + provenance migration.
--
-- New columns:
--   * users.token_version          (P0-11) — JWT invalidation counter.
--   * study_plans.trigger_attempt_id, trigger_assessment_id,
--     mastery_snapshot             (P1-4)  — plan provenance.
--
-- New table:
--   * audit_logs                   (P1-2)  — append-only auth/RBAC log.
--
-- All additions are nullable / defaulted so the migration is safe to
-- run on a populated database without downtime.

BEGIN;

-- ── users.token_version ────────────────────────────────────────────
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- ── study_plans provenance fields ──────────────────────────────────
ALTER TABLE "study_plans"
  ADD COLUMN IF NOT EXISTS "triggerAttemptId" TEXT,
  ADD COLUMN IF NOT EXISTS "triggerAssessmentId" TEXT,
  ADD COLUMN IF NOT EXISTS "masterySnapshot" JSONB;

-- Foreign keys (SET NULL so a deleted attempt / assessment doesn't
-- cascade into deleting the plan that was generated from it).
ALTER TABLE "study_plans"
  ADD CONSTRAINT "study_plans_triggerAttemptId_fkey"
    FOREIGN KEY ("triggerAttemptId")
    REFERENCES "assessment_attempts" ("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "study_plans"
  ADD CONSTRAINT "study_plans_triggerAssessmentId_fkey"
    FOREIGN KEY ("triggerAssessmentId")
    REFERENCES "assessments" ("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "study_plans_triggerAttemptId_idx"
  ON "study_plans" ("triggerAttemptId");
CREATE INDEX IF NOT EXISTS "study_plans_triggerAssessmentId_idx"
  ON "study_plans" ("triggerAssessmentId");

-- ── audit_logs ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id"        TEXT PRIMARY KEY,
  "actorId"   TEXT,
  "actorRole" TEXT,
  "entity"    TEXT NOT NULL,
  "entityId"  TEXT,
  "action"    TEXT NOT NULL,
  "metadata"  JSONB,
  "ip"        TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "audit_logs_actorId_createdAt_idx"
  ON "audit_logs" ("actorId", "createdAt");
CREATE INDEX IF NOT EXISTS "audit_logs_entity_entityId_createdAt_idx"
  ON "audit_logs" ("entity", "entityId", "createdAt");
CREATE INDEX IF NOT EXISTS "audit_logs_action_createdAt_idx"
  ON "audit_logs" ("action", "createdAt");

-- ── attempt_responses heatmap-query index ──────────────────────────
-- Speeds up the misconception heatmap aggregation by giving the
-- planner an indexed equality on isCorrect plus an IN scan on
-- confidence before the courseId join.
CREATE INDEX IF NOT EXISTS "attempt_responses_isCorrect_confidence_idx"
  ON "attempt_responses" ("isCorrect", "confidence");

COMMIT;
