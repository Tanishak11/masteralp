-- V1 Atlas Conductor — adds CouncilSession + StudyPlanRecommendation.
--
-- Surgical migration: only the new tables + their indexes + the FK
-- between them. No existing schema objects are touched. Authored from
-- the prisma migrate diff output filtered to just the V1 additions.
--
-- Drift note: the live DB has 5 untracked migrations (concept teaching
-- packs + mission type extensions) applied outside source control. This
-- migration intentionally does NOT attempt to reconcile that drift —
-- only the V1 tables are added, leaving everything else exactly as is.

-- CreateTable
CREATE TABLE "council_sessions" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "surface" TEXT NOT NULL,
    "contributions" JSONB NOT NULL,
    "conductorOutput" JSONB NOT NULL,
    "costUsd" DECIMAL(10,6) NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL,
    "agentsCalled" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "council_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_plan_recommendations" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "councilSessionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "estimatedMinutes" INTEGER NOT NULL,
    "successCriteria" TEXT NOT NULL,
    "studyPlan" JSONB NOT NULL,
    "reasoningCard" JSONB NOT NULL,
    "misconceptionInsight" TEXT,
    "confidenceInsight" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),

    CONSTRAINT "study_plan_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "council_sessions_studentId_courseId_createdAt_idx" ON "council_sessions"("studentId", "courseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "study_plan_recommendations_councilSessionId_key" ON "study_plan_recommendations"("councilSessionId");

-- CreateIndex
CREATE INDEX "study_plan_recommendations_studentId_courseId_status_expire_idx" ON "study_plan_recommendations"("studentId", "courseId", "status", "expiresAt");

-- AddForeignKey
ALTER TABLE "study_plan_recommendations" ADD CONSTRAINT "study_plan_recommendations_councilSessionId_fkey" FOREIGN KEY ("councilSessionId") REFERENCES "council_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
