-- Phase 1 — Director Foundation.
-- Strictly additive: new tables, one new enum, new LearningEventType values.
-- No drops, no destructive alters. Safe to apply alongside live data.
-- The existing PathPlanCache stays in place for one release; the Director
-- runner reads-through to it during the cutover, then it becomes a fallback.

-- CreateEnum: replanning-trigger catalog for the Director state machine.
CREATE TYPE "DirectorTriggerType" AS ENUM (
  'PHASE_COMPLETE',
  'MASTERY_TRANSITION',
  'THREE_WRONG',
  'NEW_MEMORY',
  'DEADLINE_APPROACH',
  'DAILY_CRON',
  'MANUAL_PULL',
  'SYLLABUS_CHANGE',
  'NUDGE_ACK',
  'COLD_START'
);

-- AlterEnum: extend LearningEventType with Director + downstream Phase event values.
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'DIRECTOR_TICKED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'DIRECTOR_REPLANNED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'KNOWLEDGE_STATE_UPDATED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'NUDGE_GENERATED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'NUDGE_DELIVERED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'NUDGE_ACTED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'NUDGE_DISMISSED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'TEACH_BACK_SUBMITTED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'TEACH_BACK_SCORED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'WORK_ANALYSIS_SUBMITTED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'COUNCIL_AGENT_INVOKED';

-- CreateTable: persistent per-(student, course) Director state.
CREATE TABLE "director_state" (
    "studentId"     TEXT       NOT NULL,
    "courseId"      TEXT       NOT NULL,
    "workingMemory" JSONB      NOT NULL,
    "currentPlan"   JSONB      NOT NULL,
    "inbox"         JSONB,
    "version"       INTEGER    NOT NULL DEFAULT 0,
    "expiresAt"     TIMESTAMP(3),
    "generatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "director_state_pkey" PRIMARY KEY ("studentId","courseId")
);

-- CreateIndex
CREATE INDEX "director_state_updatedAt_idx" ON "director_state"("updatedAt");
CREATE INDEX "director_state_expiresAt_idx" ON "director_state"("expiresAt");

-- AddForeignKey
ALTER TABLE "director_state"
  ADD CONSTRAINT "director_state_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "director_state"
  ADD CONSTRAINT "director_state_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: append-only Director tick log.
CREATE TABLE "director_ticks" (
    "id"           TEXT       NOT NULL,
    "studentId"    TEXT       NOT NULL,
    "courseId"     TEXT       NOT NULL,
    "triggeredBy"  "DirectorTriggerType" NOT NULL,
    "eventRef"     TEXT,
    "agentsCalled" TEXT[]     NOT NULL DEFAULT ARRAY[]::TEXT[],
    "trace"        JSONB      NOT NULL,
    "durationMs"   INTEGER    NOT NULL,
    "costUsd"      DECIMAL(10,6) NOT NULL DEFAULT 0,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "director_ticks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "director_ticks_studentId_courseId_createdAt_idx"
  ON "director_ticks"("studentId", "courseId", "createdAt");
CREATE INDEX "director_ticks_triggeredBy_createdAt_idx"
  ON "director_ticks"("triggeredBy", "createdAt");

-- AddForeignKey
ALTER TABLE "director_ticks"
  ADD CONSTRAINT "director_ticks_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "director_ticks"
  ADD CONSTRAINT "director_ticks_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
