-- Mastery Path v2 — Agent layer.
-- Strictly additive: adds two new tables, one enum, and one boolean column on
-- users. No drops, no destructive alters. Safe to apply alongside live CS 47
-- pilot data (v2 is gated behind users.masteryPathV2 + NEXT_PUBLIC_MASTERY_PATH_V2).

-- CreateEnum
CREATE TYPE "AgentMemoryType" AS ENUM ('MISCONCEPTION', 'PREFERENCE', 'GOAL', 'FACT', 'BEHAVIOR');

-- AlterTable: feature gate
ALTER TABLE "users" ADD COLUMN "masteryPathV2" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable: persistent agent memory
CREATE TABLE "agent_memory" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT,
    "type" "AgentMemoryType" NOT NULL,
    "content" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "evidenceEventIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "agent_memory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_memory_studentId_courseId_type_deletedAt_idx" ON "agent_memory"("studentId", "courseId", "type", "deletedAt");
CREATE INDEX "agent_memory_studentId_deletedAt_updatedAt_idx" ON "agent_memory"("studentId", "deletedAt", "updatedAt");

-- AddForeignKey
ALTER TABLE "agent_memory" ADD CONSTRAINT "agent_memory_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agent_memory" ADD CONSTRAINT "agent_memory_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: per (student, course) Path Planner cache
CREATE TABLE "path_plan_cache" (
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "agentTrace" JSONB,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "path_plan_cache_pkey" PRIMARY KEY ("studentId","courseId")
);

-- CreateIndex
CREATE INDEX "path_plan_cache_expiresAt_idx" ON "path_plan_cache"("expiresAt");

-- AddForeignKey
ALTER TABLE "path_plan_cache" ADD CONSTRAINT "path_plan_cache_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "path_plan_cache" ADD CONSTRAINT "path_plan_cache_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
