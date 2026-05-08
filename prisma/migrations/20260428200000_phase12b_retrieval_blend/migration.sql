-- Phase 12b — Retrieval cosine/signal blend + Bayesian weight tuning.
--
-- Adds:
--   * retrieval_weights — versioned blend constants. The active row
--     (promotedAt set, retiredAt null) drives `retrieveChunks()` at request
--     time via a 60s in-process cache. Generic JSON `weights` bag covers
--     cosine/signal blend AND every magic-number bump that used to live in
--     code, so future tuning targets (e.g. topic-bump multiplier) plug in
--     without a migration.
--   * RETRIEVAL_WEIGHTS_PROMOTED enum value for audit.
--
-- Seed v1 with the current code constants AND a 0.7 / 0.3 signal/cosine
-- blend so the Bayesian tuner has a starting point. With these weights,
-- the v2 ranker's behavior is preserved when cosine = 0 for chunks
-- without embeddings (the alphaSignal portion dominates).

CREATE TABLE "retrieval_weights" (
  "id"          TEXT PRIMARY KEY,
  "version"     INTEGER NOT NULL,
  "weights"     JSONB NOT NULL,
  "evalScore"   DOUBLE PRECISION,
  "promotedAt"  TIMESTAMP(3),
  "promotedBy"  TEXT,
  "retiredAt"   TIMESTAMP(3),
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notes"       TEXT
);
CREATE UNIQUE INDEX "retrieval_weights_version_unique" ON "retrieval_weights" ("version");
-- At most one active version (the cache reads the most recent promoted
-- row that hasn't been retired).
CREATE UNIQUE INDEX "retrieval_weights_active_unique"
  ON "retrieval_weights" ("promotedAt")
  WHERE "promotedAt" IS NOT NULL AND "retiredAt" IS NULL;
CREATE INDEX "retrieval_weights_promotedAt_idx"
  ON "retrieval_weights" ("promotedAt" DESC);

INSERT INTO "retrieval_weights" ("id", "version", "weights", "promotedAt", "notes") VALUES (
  'rw-seed-v1',
  1,
  '{
    "alphaSignal": 0.7,
    "betaCosine": 0.3,
    "minSimilarity": 0.0,
    "topicBumpHigh": 4.5,
    "topicBumpMedium": 3.2,
    "topicBumpLow": 2.2,
    "topicLinkedMul": 1.4,
    "conceptBumpLinked": 3.0,
    "conceptBumpUnlinked": 2.0,
    "textFallbackTopic": 1.6,
    "textFallbackConcept": 1.2,
    "shapePreferBump": 1.5,
    "qualityBase": 0.85,
    "qualityRange": 0.30,
    "highPriorityMul": 1.12,
    "exactPhraseFactor": 4,
    "sectionMatchFactor": 2,
    "paddingScore": 0.1
  }'::jsonb,
  NOW(),
  'Seed: current code constants + initial 0.7/0.3 signal/cosine blend.'
);

ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'RETRIEVAL_WEIGHTS_PROMOTED';
