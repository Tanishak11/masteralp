-- Phase 5 — Long-Horizon Plan + Calendar Awareness.
-- Strictly additive: new strategic_plans table. No changes to legacy
-- structures.

CREATE TABLE "strategic_plans" (
    "id"          TEXT         NOT NULL,
    "studentId"   TEXT         NOT NULL,
    "courseId"    TEXT         NOT NULL,
    "weekStart"   TIMESTAMP(3) NOT NULL,
    "payload"     JSONB        NOT NULL,
    "version"     INTEGER      NOT NULL DEFAULT 1,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "strategic_plans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "strategic_plans_studentId_courseId_weekStart_key"
  ON "strategic_plans"("studentId", "courseId", "weekStart");

CREATE INDEX "strategic_plans_studentId_courseId_generatedAt_idx"
  ON "strategic_plans"("studentId", "courseId", "generatedAt");
