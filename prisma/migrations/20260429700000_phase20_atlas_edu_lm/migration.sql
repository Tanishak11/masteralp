-- Phase 20 — Atlas-Edu-LM (Shadow V1).
--
-- First of 4 parallel phases. Adds the persistent capture pipeline + model
-- version registry + shadow-eval rows that let us distill a domain-specific
-- foundation model from the council's tool-augmented reasoning traces.
-- Capture is gated at the application layer behind `ATLAS_EDU_TRACE_CAPTURE=1`
-- (default off) — the schema is dormant until that env is enabled.
--
-- Adds:
--   * `AtlasEduModelStatus` enum (TRAINING / READY / ACTIVE / RETIRED).
--   * `agent_training_traces` — full per-call council trace (system prompt,
--     messages, tool definitions, tool calls, raw OpenAI completion, parsed
--     output, token + cost telemetry, optional verifier score and tags).
--   * `atlas_edu_model_versions` — distilled-model lifecycle registry.
--   * `atlas_edu_shadow_eval_runs` — side-by-side council-vs-distilled
--     scoring rows; distilled-side fields nullable for the failure path.
--
-- All additive, reversible by DROP. No existing tables are altered.

CREATE TYPE "AtlasEduModelStatus" AS ENUM ('TRAINING', 'READY', 'ACTIVE', 'RETIRED');

CREATE TABLE "agent_training_traces" (
  "id"              TEXT PRIMARY KEY,
  "agentId"         TEXT NOT NULL,
  "promptVersion"   TEXT NOT NULL,
  "sessionId"       TEXT,
  "userId"          TEXT,
  "courseId"        TEXT,
  "modelUsed"       TEXT NOT NULL,
  "systemPrompt"    TEXT NOT NULL,
  "messages"        JSONB NOT NULL,
  "toolDefinitions" JSONB NOT NULL DEFAULT '[]',
  "toolCalls"       JSONB NOT NULL DEFAULT '[]',
  "finalOutput"     JSONB NOT NULL,
  "rawCompletion"   JSONB,
  "inputTokens"     INTEGER NOT NULL DEFAULT 0,
  "outputTokens"    INTEGER NOT NULL DEFAULT 0,
  "stopReason"      TEXT,
  "verifierScore"   DOUBLE PRECISION,
  "tags"            TEXT[] NOT NULL DEFAULT '{}',
  "capturedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "agent_training_traces_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL,
  CONSTRAINT "agent_training_traces_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL
);

CREATE INDEX "agent_training_traces_agentId_capturedAt_idx"
  ON "agent_training_traces" ("agentId", "capturedAt" DESC);
CREATE INDEX "agent_training_traces_capturedAt_idx"
  ON "agent_training_traces" ("capturedAt" DESC);
CREATE INDEX "agent_training_traces_modelUsed_capturedAt_idx"
  ON "agent_training_traces" ("modelUsed", "capturedAt" DESC);
CREATE INDEX "agent_training_traces_sessionId_idx"
  ON "agent_training_traces" ("sessionId");

CREATE TABLE "atlas_edu_model_versions" (
  "id"              TEXT PRIMARY KEY,
  "name"            TEXT NOT NULL,
  "baseModel"       TEXT NOT NULL,
  "trainingDataset" JSONB NOT NULL,
  "modalEndpoint"   TEXT,
  "modelPath"       TEXT,
  "status"          "AtlasEduModelStatus" NOT NULL DEFAULT 'TRAINING',
  "evalSummary"     JSONB,
  "costPer1kTokens" DECIMAL(10,8) NOT NULL DEFAULT 0,
  "trainedAt"       TIMESTAMP(3),
  "promotedAt"      TIMESTAMP(3),
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "atlas_edu_model_versions_name_key"
  ON "atlas_edu_model_versions" ("name");
CREATE INDEX "atlas_edu_model_versions_status_idx"
  ON "atlas_edu_model_versions" ("status");
CREATE INDEX "atlas_edu_model_versions_createdAt_idx"
  ON "atlas_edu_model_versions" ("createdAt" DESC);

CREATE TABLE "atlas_edu_shadow_eval_runs" (
  "id"                 TEXT PRIMARY KEY,
  "modelVersionId"     TEXT NOT NULL,
  "agentId"            TEXT NOT NULL,
  "fixtureName"        TEXT NOT NULL,
  "councilOutput"      JSONB NOT NULL,
  "councilScore"       DOUBLE PRECISION,
  "councilFailures"    JSONB NOT NULL DEFAULT '[]',
  "councilLatencyMs"   INTEGER NOT NULL,
  "councilCostUsd"     DECIMAL(10,6) NOT NULL,
  "distilledOutput"    JSONB,
  "distilledScore"     DOUBLE PRECISION,
  "distilledFailures"  JSONB NOT NULL DEFAULT '[]',
  "distilledLatencyMs" INTEGER,
  "distilledCostUsd"   DECIMAL(10,6),
  "agreementJaccard"   DOUBLE PRECISION,
  "passDelta"          DOUBLE PRECISION,
  "errorMessage"       TEXT,
  "ranAt"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "atlas_edu_shadow_eval_runs_modelVersionId_fkey"
    FOREIGN KEY ("modelVersionId") REFERENCES "atlas_edu_model_versions"("id") ON DELETE CASCADE
);

CREATE INDEX "atlas_edu_shadow_eval_runs_modelVersionId_ranAt_idx"
  ON "atlas_edu_shadow_eval_runs" ("modelVersionId", "ranAt" DESC);
CREATE INDEX "atlas_edu_shadow_eval_runs_agentId_ranAt_idx"
  ON "atlas_edu_shadow_eval_runs" ("agentId", "ranAt" DESC);
