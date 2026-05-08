-- Phase 6 — Atlas Pings (proactive nudges).
-- Strictly additive: two new enums + one new table.

CREATE TYPE "NudgeKind" AS ENUM (
  'FORGETTING_DUE',
  'DEADLINE_PRESSURE',
  'STREAK_SAVE',
  'PATTERN_ALERT',
  'WIN_CELEBRATION'
);

CREATE TYPE "NudgeUrgency" AS ENUM ('LOW', 'MED', 'HIGH');

CREATE TABLE "atlas_nudges" (
    "id"          TEXT          NOT NULL,
    "studentId"   TEXT          NOT NULL,
    "courseId"    TEXT,
    "kind"        "NudgeKind"   NOT NULL,
    "urgency"     "NudgeUrgency" NOT NULL DEFAULT 'LOW',
    "payload"     JSONB         NOT NULL,
    "dedupKey"    TEXT,
    "scheduledAt" TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt"   TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dismissedAt" TIMESTAMP(3),
    "actedAt"     TIMESTAMP(3),

    CONSTRAINT "atlas_nudges_pkey" PRIMARY KEY ("id")
);

-- Idempotency: same (student, dedupKey) collapses re-runs.
CREATE UNIQUE INDEX "atlas_nudges_studentId_dedupKey_key"
  ON "atlas_nudges"("studentId", "dedupKey");

-- Inbox listing.
CREATE INDEX "atlas_nudges_studentId_scheduledAt_dismissedAt_idx"
  ON "atlas_nudges"("studentId", "scheduledAt", "dismissedAt");

-- Today-banner lookup (filter to courseId + urgency=HIGH + not dismissed).
CREATE INDEX "atlas_nudges_studentId_courseId_urgency_dismissedAt_idx"
  ON "atlas_nudges"("studentId", "courseId", "urgency", "dismissedAt");
