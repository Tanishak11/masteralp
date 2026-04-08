-- Materials intelligence — knowledge graph wiring
-- Adds: traceability fields on Question, link provenance on
-- MaterialTopicEntry/MaterialConceptEntry, and the AssessmentMaterial +
-- StudyPlanMaterial junction tables. Idempotent — safe to re-apply.

-- ── LinkSource enum ────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE "LinkSource" AS ENUM (
    'EXACT',
    'FUZZY',
    'AI_INFERRED',
    'MANUAL',
    'UNLINKED'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ── questions: source material/chunk traceability ─────────────────────────
ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "sourceMaterialId" TEXT;
ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "sourceMaterialChunkId" TEXT;
CREATE INDEX IF NOT EXISTS "questions_sourceMaterialId_idx"      ON "questions"("sourceMaterialId");
CREATE INDEX IF NOT EXISTS "questions_sourceMaterialChunkId_idx" ON "questions"("sourceMaterialChunkId");

DO $$ BEGIN
  ALTER TABLE "questions"
    ADD CONSTRAINT "questions_sourceMaterialId_fkey"
    FOREIGN KEY ("sourceMaterialId") REFERENCES "materials"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "questions"
    ADD CONSTRAINT "questions_sourceMaterialChunkId_fkey"
    FOREIGN KEY ("sourceMaterialChunkId") REFERENCES "material_chunks"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ── material_topic_entries: link provenance ───────────────────────────────
ALTER TABLE "material_topic_entries" ADD COLUMN IF NOT EXISTS "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED';
ALTER TABLE "material_topic_entries" ADD COLUMN IF NOT EXISTS "linkConfidence" DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS "material_topic_entries_linkSource_idx" ON "material_topic_entries"("linkSource");

-- Backfill: any existing entry with a courseTopicId is treated as EXACT
-- (best assumption — the existing fuzzy matcher already wrote it).
UPDATE "material_topic_entries"
SET "linkSource" = 'EXACT'
WHERE "courseTopicId" IS NOT NULL AND "linkSource" = 'UNLINKED';

-- ── material_concept_entries: link provenance ─────────────────────────────
ALTER TABLE "material_concept_entries" ADD COLUMN IF NOT EXISTS "linkSource" "LinkSource" NOT NULL DEFAULT 'UNLINKED';
ALTER TABLE "material_concept_entries" ADD COLUMN IF NOT EXISTS "linkConfidence" DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS "material_concept_entries_linkSource_idx" ON "material_concept_entries"("linkSource");

UPDATE "material_concept_entries"
SET "linkSource" = 'EXACT'
WHERE "courseConceptId" IS NOT NULL AND "linkSource" = 'UNLINKED';

-- ── assessment_materials junction table ───────────────────────────────────
CREATE TABLE IF NOT EXISTS "assessment_materials" (
  "id"            TEXT NOT NULL,
  "assessmentId"  TEXT NOT NULL,
  "materialId"    TEXT NOT NULL,
  "role"          TEXT NOT NULL DEFAULT 'source',
  "questionCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "assessment_materials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "assessment_materials_assessmentId_materialId_key"
  ON "assessment_materials"("assessmentId", "materialId");

CREATE INDEX IF NOT EXISTS "assessment_materials_materialId_idx"
  ON "assessment_materials"("materialId");

DO $$ BEGIN
  ALTER TABLE "assessment_materials"
    ADD CONSTRAINT "assessment_materials_assessmentId_fkey"
    FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "assessment_materials"
    ADD CONSTRAINT "assessment_materials_materialId_fkey"
    FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ── study_plan_materials junction table ───────────────────────────────────
CREATE TABLE IF NOT EXISTS "study_plan_materials" (
  "id"           TEXT NOT NULL,
  "planId"       TEXT NOT NULL,
  "materialId"   TEXT NOT NULL,
  "role"         TEXT NOT NULL DEFAULT 'source',
  "missionCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "study_plan_materials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "study_plan_materials_planId_materialId_key"
  ON "study_plan_materials"("planId", "materialId");

CREATE INDEX IF NOT EXISTS "study_plan_materials_materialId_idx"
  ON "study_plan_materials"("materialId");

DO $$ BEGIN
  ALTER TABLE "study_plan_materials"
    ADD CONSTRAINT "study_plan_materials_planId_fkey"
    FOREIGN KEY ("planId") REFERENCES "study_plans"("id") ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "study_plan_materials"
    ADD CONSTRAINT "study_plan_materials_materialId_fkey"
    FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
