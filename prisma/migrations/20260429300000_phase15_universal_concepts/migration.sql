-- Phase 15 — Universal Skill Graph: cross-course memory.
--
-- Adds:
--   * `universal_concepts` — canonical concept layer above per-course
--     `concepts`. Embedded so the auto-linker can cosine-match new
--     course Concepts against the existing universe. Self-referential
--     `parentId` for forward-compat with Phase 16 credentials hierarchy.
--   * `universal_concept_links` — 1:1 link from a per-course Concept to
--     its UniversalConcept. The unique index on conceptId enforces
--     "one course concept maps to one universal". `source` distinguishes
--     auto-linked from professor-confirmed for the review queue.
--   * `universal_knowledge_states` — per-(student, universalConcept)
--     pKnown rollup. Recomputed daily from contributing per-course
--     KnowledgeState rows. Composite PK; no surrogate id needed.
--   * 4 LearningEventType values for cron telemetry, link audit trail,
--     professor confirmation audit, and onboarding-boost prior firing.
--
-- All additive. Reversible by DROP of new objects + columns. The new
-- enum values are ADDed with IF NOT EXISTS so a partial down/up cycle
-- doesn't trip on already-present values.

CREATE TABLE "universal_concepts" (
  "id"          TEXT PRIMARY KEY,
  "slug"        TEXT NOT NULL,
  "name"        TEXT NOT NULL,
  "description" TEXT,
  "embedding"   vector(1536),
  "parentId"    TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "universal_concepts_parentId_fkey"
    FOREIGN KEY ("parentId") REFERENCES "universal_concepts"("id") ON DELETE SET NULL
);

CREATE UNIQUE INDEX "universal_concepts_slug_key"
  ON "universal_concepts" ("slug");
CREATE INDEX "universal_concepts_parentId_idx"
  ON "universal_concepts" ("parentId");

CREATE TABLE "universal_concept_links" (
  "id"                 TEXT PRIMARY KEY,
  "conceptId"          TEXT NOT NULL,
  "universalConceptId" TEXT NOT NULL,
  "mappingConfidence"  DOUBLE PRECISION NOT NULL,
  "source"             TEXT NOT NULL,
  "reviewedAt"         TIMESTAMP(3),
  "reviewedBy"         TEXT,
  "createdAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "universal_concept_links_conceptId_fkey"
    FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE CASCADE,
  CONSTRAINT "universal_concept_links_universalConceptId_fkey"
    FOREIGN KEY ("universalConceptId") REFERENCES "universal_concepts"("id") ON DELETE CASCADE,
  CONSTRAINT "universal_concept_links_reviewedBy_fkey"
    FOREIGN KEY ("reviewedBy") REFERENCES "users"("id") ON DELETE SET NULL
);

CREATE UNIQUE INDEX "universal_concept_links_conceptId_key"
  ON "universal_concept_links" ("conceptId");
CREATE INDEX "universal_concept_links_universalConceptId_idx"
  ON "universal_concept_links" ("universalConceptId");
CREATE INDEX "universal_concept_links_source_reviewedAt_idx"
  ON "universal_concept_links" ("source", "reviewedAt");

CREATE TABLE "universal_knowledge_states" (
  "studentId"          TEXT NOT NULL,
  "universalConceptId" TEXT NOT NULL,
  "pKnown"             DOUBLE PRECISION NOT NULL,
  "recencyDays"        INTEGER NOT NULL,
  "evidence"           JSONB NOT NULL DEFAULT '[]',
  "updatedAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY ("studentId", "universalConceptId"),

  CONSTRAINT "universal_knowledge_states_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "universal_knowledge_states_universalConceptId_fkey"
    FOREIGN KEY ("universalConceptId") REFERENCES "universal_concepts"("id") ON DELETE CASCADE
);

CREATE INDEX "universal_knowledge_states_studentId_pKnown_idx"
  ON "universal_knowledge_states" ("studentId", "pKnown" DESC);
CREATE INDEX "universal_knowledge_states_universalConceptId_idx"
  ON "universal_knowledge_states" ("universalConceptId");

ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'UNIVERSAL_ROLLUP_RECOMPUTED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'UNIVERSAL_LINK_AUTO_CREATED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'UNIVERSAL_LINK_CONFIRMED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'UNIVERSAL_PRIOR_APPLIED';
