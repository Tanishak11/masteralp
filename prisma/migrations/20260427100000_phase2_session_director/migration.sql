-- Phase 2 — Live in-session adaptation.
-- Strictly additive: new enum, one new table. No drops, no destructive alters.
-- The legacy SessionPhaseEnum on study_sessions stays untouched.

-- CreateEnum: Director-chosen phases. Extends legacy phase set with three
-- first-class adaptive actions: BRANCH_TO_PREREQ, ABORT, DEEPEN.
CREATE TYPE "SessionDirectorPhase" AS ENUM (
  'WARMUP',
  'TEACH',
  'GUIDED',
  'MIXED',
  'BOSS',
  'RESCUE',
  'REFLECT',
  'BRANCH_TO_PREREQ',
  'ABORT',
  'DEEPEN',
  'COMPLETE'
);

-- CreateTable: append-only Director phase-decision log.
CREATE TABLE "session_director_decisions" (
    "id"              TEXT                   NOT NULL,
    "sessionId"       TEXT                   NOT NULL,
    "afterQuestionId" TEXT,
    "inputSignals"    JSONB                  NOT NULL,
    "chosenPhase"     "SessionDirectorPhase" NOT NULL,
    "reasoningLine"   TEXT                   NOT NULL,
    "agentsCalled"    TEXT[]                 NOT NULL DEFAULT ARRAY[]::TEXT[],
    "model"           TEXT,
    "inputTokens"     INTEGER                NOT NULL DEFAULT 0,
    "outputTokens"    INTEGER                NOT NULL DEFAULT 0,
    "latencyMs"       INTEGER                NOT NULL DEFAULT 0,
    "createdAt"       TIMESTAMP(3)           NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_director_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "session_director_decisions_sessionId_createdAt_idx"
  ON "session_director_decisions"("sessionId", "createdAt");
