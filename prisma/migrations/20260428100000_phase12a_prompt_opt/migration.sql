-- Phase 12a — DSPy-style prompt optimization loop.
--
-- Adds two tables:
--   * prompt_candidates  — every PromptCandidate the meta-prompter agent
--                          generates, plus the source-of-truth seed for
--                          each agent. At most one row per agentId can
--                          be "active" (promotedAt set, retiredAt null) —
--                          enforced by the partial unique index below.
--   * eval_runs          — per-fixture results of replaying a candidate
--                          (or the incumbent baseline) through councilCall.
--
-- Adds three LearningEventType enum values for audit trail.

CREATE TABLE "prompt_candidates" (
  "id"               TEXT PRIMARY KEY,
  "agentId"          TEXT NOT NULL,
  "parentVersionId"  TEXT,
  "systemPrompt"     TEXT NOT NULL,
  "rationale"        TEXT NOT NULL,
  "generatedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "generatedByAgent" TEXT NOT NULL,
  "promotedAt"       TIMESTAMP(3),
  "promotedBy"       TEXT,
  "retiredAt"        TIMESTAMP(3),
  "evalScore"        DOUBLE PRECISION,
  "evalCostUsd"      DECIMAL(10, 6),
  "evalRunSetId"     TEXT
);
CREATE INDEX "prompt_candidates_agentId_generatedAt_idx"
  ON "prompt_candidates" ("agentId", "generatedAt" DESC);
CREATE INDEX "prompt_candidates_agentId_promotedAt_idx"
  ON "prompt_candidates" ("agentId", "promotedAt" DESC);
-- At most one active candidate per agent.
CREATE UNIQUE INDEX "prompt_candidates_active_unique"
  ON "prompt_candidates" ("agentId")
  WHERE "promotedAt" IS NOT NULL AND "retiredAt" IS NULL;

CREATE TABLE "eval_runs" (
  "id"             TEXT PRIMARY KEY,
  "agentId"        TEXT NOT NULL,
  "candidateId"    TEXT,
  "fixtureName"    TEXT NOT NULL,
  "fixtureMode"    TEXT,
  "passed"         BOOLEAN NOT NULL,
  "failures"       JSONB NOT NULL DEFAULT '[]'::JSONB,
  "model"          TEXT NOT NULL,
  "inputTokens"    INTEGER NOT NULL DEFAULT 0,
  "outputTokens"   INTEGER NOT NULL DEFAULT 0,
  "estimatedCost"  DECIMAL(10, 6) NOT NULL DEFAULT 0,
  "durationMs"     INTEGER NOT NULL,
  "evalRunSetId"   TEXT NOT NULL,
  "scoredAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "eval_runs_agentId_scoredAt_idx"
  ON "eval_runs" ("agentId", "scoredAt" DESC);
CREATE INDEX "eval_runs_evalRunSetId_idx" ON "eval_runs" ("evalRunSetId");
CREATE INDEX "eval_runs_candidateId_idx" ON "eval_runs" ("candidateId");

ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'PROMPT_CANDIDATE_GENERATED';
ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'PROMPT_CANDIDATE_PROMOTED';
ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'EVAL_RUN_COMPLETED';
