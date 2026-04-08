-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ContentDifficulty" AS ENUM ('INTRODUCTORY', 'INTERMEDIATE', 'ADVANCED', 'MIXED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "RecommendedUse" AS ENUM ('LECTURE_COMPANION', 'PRE_EXAM_REVIEW', 'REMEDIATION', 'DEEP_DIVE', 'QUICK_REFERENCE', 'PRACTICE', 'FOUNDATIONAL', 'SUPPLEMENTARY');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- AlterTable: material_folders - add courseId
ALTER TABLE "material_folders" ADD COLUMN IF NOT EXISTS "courseId" TEXT;
CREATE INDEX IF NOT EXISTS "material_folders_courseId_idx" ON "material_folders"("courseId");

-- AlterTable: materials - add content intelligence fields
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "materialType" "MaterialType" NOT NULL DEFAULT 'OTHER';
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "difficulty" "ContentDifficulty";
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "estimatedStudyMins" INTEGER;
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "qualityScore" DOUBLE PRECISION;
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "recommendedUses" JSONB;
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "learningObjectives" JSONB;
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "prerequisiteTopics" JSONB;
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "assessmentRelevance" JSONB;
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "moduleOrUnit" TEXT;
ALTER TABLE "materials" ADD COLUMN IF NOT EXISTS "chapterRef" TEXT;

CREATE INDEX IF NOT EXISTS "materials_difficulty_idx" ON "materials"("difficulty");
CREATE INDEX IF NOT EXISTS "materials_materialType_idx" ON "materials"("materialType");
CREATE INDEX IF NOT EXISTS "materials_moduleOrUnit_idx" ON "materials"("moduleOrUnit");

-- AlterTable: material_insights - add enhanced intelligence fields
ALTER TABLE "material_insights" ADD COLUMN IF NOT EXISTS "learningObjectives" JSONB;
ALTER TABLE "material_insights" ADD COLUMN IF NOT EXISTS "recommendedUses" JSONB;
ALTER TABLE "material_insights" ADD COLUMN IF NOT EXISTS "prerequisiteTopics" JSONB;
ALTER TABLE "material_insights" ADD COLUMN IF NOT EXISTS "assessmentRelevance" JSONB;
ALTER TABLE "material_insights" ADD COLUMN IF NOT EXISTS "estimatedStudyMins" INTEGER;
ALTER TABLE "material_insights" ADD COLUMN IF NOT EXISTS "moduleDetected" TEXT;
ALTER TABLE "material_insights" ADD COLUMN IF NOT EXISTS "chapterDetected" TEXT;
ALTER TABLE "material_insights" ADD COLUMN IF NOT EXISTS "keyQuestions" JSONB;

-- AlterTable: material_topic_entries - add course taxonomy link
ALTER TABLE "material_topic_entries" ADD COLUMN IF NOT EXISTS "courseTopicId" TEXT;
CREATE INDEX IF NOT EXISTS "material_topic_entries_courseTopicId_idx" ON "material_topic_entries"("courseTopicId");
CREATE INDEX IF NOT EXISTS "material_topic_entries_name_idx" ON "material_topic_entries"("name");

-- AlterTable: material_concept_entries - add course taxonomy link
ALTER TABLE "material_concept_entries" ADD COLUMN IF NOT EXISTS "courseConceptId" TEXT;
CREATE INDEX IF NOT EXISTS "material_concept_entries_courseConceptId_idx" ON "material_concept_entries"("courseConceptId");
CREATE INDEX IF NOT EXISTS "material_concept_entries_name_idx" ON "material_concept_entries"("name");

-- CreateTable: material_relationships
CREATE TABLE IF NOT EXISTS "material_relationships" (
    "id" TEXT NOT NULL,
    "fromMaterialId" TEXT NOT NULL,
    "toMaterialId" TEXT NOT NULL,
    "relationType" TEXT NOT NULL,
    "strength" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_relationships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "material_relationships_fromMaterialId_toMaterialId_relationType_key" ON "material_relationships"("fromMaterialId", "toMaterialId", "relationType");
CREATE INDEX IF NOT EXISTS "material_relationships_fromMaterialId_idx" ON "material_relationships"("fromMaterialId");
CREATE INDEX IF NOT EXISTS "material_relationships_toMaterialId_idx" ON "material_relationships"("toMaterialId");

ALTER TABLE "material_relationships" DROP CONSTRAINT IF EXISTS "material_relationships_fromMaterialId_fkey";
ALTER TABLE "material_relationships" ADD CONSTRAINT "material_relationships_fromMaterialId_fkey" FOREIGN KEY ("fromMaterialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "material_relationships" DROP CONSTRAINT IF EXISTS "material_relationships_toMaterialId_fkey";
ALTER TABLE "material_relationships" ADD CONSTRAINT "material_relationships_toMaterialId_fkey" FOREIGN KEY ("toMaterialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
