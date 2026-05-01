-- Phase 14 — Live Lecture Copilot.
--
-- Adds:
--   * `lecture_sessions`     — one row per live class.
--   * `lecture_chunks`       — Zoom transcript chunks; concept-matching
--                              writes conceptMatchId + conceptScore.
--   * `lecture_whisper_cards`— Lecture Copilot agent emissions.
--   * `lecture_pulses`       — student in-app pulse responses.
--   * 5 LearningEventType values for the lecture lifecycle audit trail.
--
-- All additive. Reversible by DROP of new objects + columns.

CREATE TABLE "lecture_sessions" (
  "id"                    TEXT PRIMARY KEY,
  "courseId"              TEXT NOT NULL,
  "professorId"           TEXT NOT NULL,
  "zoomMeetingId"         TEXT,
  "startedAt"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt"               TIMESTAMP(3),
  "currentTopicConceptId" TEXT,
  "pulseSummary"          JSONB NOT NULL DEFAULT '{}',
  "postLessonsQueued"     INTEGER NOT NULL DEFAULT 0,

  CONSTRAINT "lecture_sessions_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE,
  CONSTRAINT "lecture_sessions_professorId_fkey"
    FOREIGN KEY ("professorId") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "lecture_sessions_courseId_startedAt_idx"
  ON "lecture_sessions" ("courseId", "startedAt" DESC);
CREATE INDEX "lecture_sessions_zoomMeetingId_idx"
  ON "lecture_sessions" ("zoomMeetingId");

CREATE TABLE "lecture_chunks" (
  "id"             TEXT PRIMARY KEY,
  "sessionId"      TEXT NOT NULL,
  "ts"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "speaker"        TEXT,
  "text"           TEXT NOT NULL,
  "conceptMatchId" TEXT,
  "conceptScore"   DOUBLE PRECISION,

  CONSTRAINT "lecture_chunks_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "lecture_sessions"("id") ON DELETE CASCADE
);
CREATE INDEX "lecture_chunks_sessionId_ts_idx" ON "lecture_chunks" ("sessionId", "ts");
CREATE INDEX "lecture_chunks_conceptMatchId_idx" ON "lecture_chunks" ("conceptMatchId");

CREATE TABLE "lecture_whisper_cards" (
  "id"          TEXT PRIMARY KEY,
  "sessionId"   TEXT NOT NULL,
  "ts"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "headline"    TEXT NOT NULL,
  "body"        TEXT NOT NULL,
  "conceptId"   TEXT,
  "kind"        TEXT NOT NULL,
  "accepted"    BOOLEAN,
  "dismissedAt" TIMESTAMP(3),

  CONSTRAINT "lecture_whisper_cards_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "lecture_sessions"("id") ON DELETE CASCADE
);
CREATE INDEX "lecture_whisper_cards_sessionId_ts_idx" ON "lecture_whisper_cards" ("sessionId", "ts");

CREATE TABLE "lecture_pulses" (
  "id"        TEXT PRIMARY KEY,
  "sessionId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "ts"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "rating"    INTEGER NOT NULL,
  "conceptId" TEXT,

  CONSTRAINT "lecture_pulses_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "lecture_sessions"("id") ON DELETE CASCADE,
  CONSTRAINT "lecture_pulses_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "lecture_pulses_sessionId_studentId_ts_idx"
  ON "lecture_pulses" ("sessionId", "studentId", "ts");

ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'LECTURE_SESSION_STARTED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'LECTURE_SESSION_ENDED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'LECTURE_PULSE_RECEIVED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'LECTURE_WHISPER_FIRED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'LECTURE_MICRO_LESSON_QUEUED';
