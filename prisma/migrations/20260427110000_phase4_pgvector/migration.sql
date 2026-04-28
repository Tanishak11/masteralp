-- Phase 4 — Semantic Memory & Retrieval (pgvector).
-- Strictly additive: enable pgvector, add nullable embedding columns to
-- two tables, add the EmbeddingJob queue, extend LearningEventType.
-- Old rows stay valid (embedding=null); the memory writer + retrieval
-- gracefully fall back to substring / TF-IDF until rows are backfilled.

-- Enable pgvector. Idempotent.
CREATE EXTENSION IF NOT EXISTS vector;

-- AlterEnum: add EMBEDDING_BACKFILLED.
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'EMBEDDING_BACKFILLED';

-- AlterTable: add embedding columns to material_chunks.
ALTER TABLE "material_chunks"
  ADD COLUMN "embedding" vector(1536),
  ADD COLUMN "embeddedAt" TIMESTAMP(3);

-- ivfflat index for cosine similarity. lists=100 is a reasonable default
-- for our scale (~50k chunks); revisit if recall@10 drops below the
-- TF-IDF baseline on the eval set.
CREATE INDEX "material_chunks_embedding_idx"
  ON "material_chunks" USING ivfflat ("embedding" vector_cosine_ops)
  WITH (lists = 100);

-- AlterTable: add embedding columns to agent_memory.
ALTER TABLE "agent_memory"
  ADD COLUMN "embedding" vector(1536),
  ADD COLUMN "embeddedAt" TIMESTAMP(3);

CREATE INDEX "agent_memory_embedding_idx"
  ON "agent_memory" USING ivfflat ("embedding" vector_cosine_ops)
  WITH (lists = 100);

-- CreateEnum: embedding-job status.
CREATE TYPE "EmbeddingJobStatus" AS ENUM (
  'PENDING',
  'RUNNING',
  'DONE',
  'FAILED'
);

-- CreateTable: append-only embedding-job queue.
CREATE TABLE "embedding_jobs" (
    "id"           TEXT                 NOT NULL,
    "refType"      TEXT                 NOT NULL,
    "refId"        TEXT                 NOT NULL,
    "modelName"    TEXT                 NOT NULL DEFAULT 'text-embedding-3-small',
    "status"       "EmbeddingJobStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER              NOT NULL DEFAULT 0,
    "error"        TEXT,
    "createdAt"    TIMESTAMP(3)         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3)         NOT NULL,
    "startedAt"    TIMESTAMP(3),
    "completedAt"  TIMESTAMP(3),

    CONSTRAINT "embedding_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "embedding_jobs_refType_refId_status_key"
  ON "embedding_jobs"("refType", "refId", "status");

CREATE INDEX "embedding_jobs_status_createdAt_idx"
  ON "embedding_jobs"("status", "createdAt");
