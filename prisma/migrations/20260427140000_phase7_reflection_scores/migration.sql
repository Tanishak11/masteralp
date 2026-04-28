-- Phase 7 — Teach-back validator + ReflectionScore.
-- Strictly additive: one new table, no enum/column changes elsewhere.

CREATE TABLE "reflection_scores" (
    "id"               TEXT             NOT NULL,
    "sessionId"        TEXT             NOT NULL,
    "studentId"        TEXT             NOT NULL,
    "teachBackText"    TEXT             NOT NULL,
    "mechanismScore"   DOUBLE PRECISION NOT NULL,
    "transferScore"    DOUBLE PRECISION NOT NULL,
    "terminologyScore" DOUBLE PRECISION NOT NULL,
    "followUpQ"        TEXT             NOT NULL,
    "followUpA"        TEXT,
    "followUpScore"    DOUBLE PRECISION,
    "scoredBy"         TEXT             NOT NULL,
    "createdAt"        TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reflection_scores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reflection_scores_sessionId_key"
  ON "reflection_scores"("sessionId");

CREATE INDEX "reflection_scores_studentId_createdAt_idx"
  ON "reflection_scores"("studentId", "createdAt");
