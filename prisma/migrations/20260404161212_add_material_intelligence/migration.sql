-- CreateEnum
CREATE TYPE "MaterialAnalysisStatus" AS ENUM ('PENDING', 'ANALYZING', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "materials" ADD COLUMN "analysisStatus" "MaterialAnalysisStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "materials" ADD COLUMN "analysisVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "material_insights" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "shortSummary" TEXT NOT NULL,
    "detailedSummary" TEXT NOT NULL,
    "keyTakeaways" JSONB NOT NULL,
    "topicsJson" JSONB NOT NULL,
    "conceptsJson" JSONB NOT NULL,
    "factsAndFormulas" JSONB,
    "likelyTestablePoints" JSONB NOT NULL,
    "studyPriority" TEXT,
    "difficultyLevel" TEXT NOT NULL,
    "confidenceScore" DOUBLE PRECISION NOT NULL,
    "completenessScore" DOUBLE PRECISION NOT NULL,
    "completenessWarnings" JSONB,
    "modelUsed" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_topic_entries" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "parentTopic" TEXT,
    "importance" TEXT NOT NULL DEFAULT 'MEDIUM',
    "isInferred" BOOLEAN NOT NULL DEFAULT false,
    "sourceChunks" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "material_topic_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_concept_entries" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "definition" TEXT,
    "category" TEXT,
    "relatedTopics" JSONB,
    "isInferred" BOOLEAN NOT NULL DEFAULT false,
    "sourceChunks" JSONB,

    CONSTRAINT "material_concept_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "material_insights_materialId_key" ON "material_insights"("materialId");

-- CreateIndex
CREATE INDEX "material_topic_entries_materialId_idx" ON "material_topic_entries"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "material_topic_entries_materialId_name_key" ON "material_topic_entries"("materialId", "name");

-- CreateIndex
CREATE INDEX "material_concept_entries_materialId_idx" ON "material_concept_entries"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "material_concept_entries_materialId_name_key" ON "material_concept_entries"("materialId", "name");

-- AddForeignKey
ALTER TABLE "material_insights" ADD CONSTRAINT "material_insights_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_topic_entries" ADD CONSTRAINT "material_topic_entries_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_concept_entries" ADD CONSTRAINT "material_concept_entries_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
