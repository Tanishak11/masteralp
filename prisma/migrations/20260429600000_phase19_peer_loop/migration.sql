-- Phase 19 — Synthetic Peer + 1:1 Real Peer Loop.
--
-- Adds:
--   * `peer_sessions` — one row per peer-study session (synthetic or
--     real). `participantIds` is a text array (1 entry for synthetic;
--     2 for real); FK enforcement is at the application layer since
--     Postgres doesn't support array FKs.
--   * 2 new enums for kind + status.
--   * 4 LearningEventType values for the request / pair / end /
--     teach-back-graded audit trail.
--
-- All additive. Reversible by DROP.

CREATE TYPE "PeerSessionKind" AS ENUM ('SYNTHETIC', 'REAL');
CREATE TYPE "PeerSessionStatus" AS ENUM ('WAITING', 'ACTIVE', 'ENDED_OK', 'ENDED_ABANDONED');

CREATE TABLE "peer_sessions" (
  "id"              TEXT PRIMARY KEY,
  "kind"            "PeerSessionKind" NOT NULL,
  "status"          "PeerSessionStatus" NOT NULL DEFAULT 'WAITING',
  "courseId"        TEXT,
  "conceptId"       TEXT,
  "participantIds"  TEXT[] NOT NULL DEFAULT '{}',
  "startedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "pairedAt"        TIMESTAMP(3),
  "endedAt"         TIMESTAMP(3),
  "transcript"      JSONB NOT NULL DEFAULT '[]',
  "teachBackScores" JSONB NOT NULL DEFAULT '{}',

  CONSTRAINT "peer_sessions_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL,
  CONSTRAINT "peer_sessions_conceptId_fkey"
    FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE SET NULL
);

CREATE INDEX "peer_sessions_status_courseId_conceptId_idx"
  ON "peer_sessions" ("status", "courseId", "conceptId");
CREATE INDEX "peer_sessions_startedAt_idx"
  ON "peer_sessions" ("startedAt" DESC);

ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'PEER_SESSION_REQUESTED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'PEER_SESSION_PAIRED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'PEER_SESSION_ENDED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'PEER_TEACH_BACK_GRADED';
