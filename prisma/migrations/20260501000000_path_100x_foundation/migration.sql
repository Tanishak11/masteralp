-- ────────────────────────────────────────────────────────────────────
-- Path 100× foundation — additive migration.
--
-- 5 new enums, 9 new tables, 4 new columns on existing tables.
-- Zero drops. Safe to apply on a populated dev DB without data loss.
--
-- Hand-written (rather than `prisma migrate dev` auto-generated) because
-- the live dev DB has accumulated FK-shape drift from prior `db push`
-- runs; an auto-generated migration would mix Path 100× additions with
-- ~30 unrelated FK reconciliations. This file isolates the actual
-- Path 100× delta so it can be reviewed + applied cleanly.
--
-- See plan: /Users/karanvazirani/.claude/plans/tidy-mixing-whisper.md §11.4
-- ────────────────────────────────────────────────────────────────────

-- ─── New enums ─────────────────────────────────────────────────

CREATE TYPE "LectureMomentType" AS ENUM ('CONFUSED', 'CLICKED', 'BOOKMARKED');

CREATE TYPE "NotebookAuthorKind" AS ENUM ('ATLAS', 'STUDENT');

CREATE TYPE "MaterialEngagementType" AS ENUM ('OPENED', 'DWELLED', 'HIGHLIGHTED', 'CONFUSED', 'COMPLETED');

CREATE TYPE "ExamRunwayPhaseType" AS ENUM ('SURVEY', 'DRILL', 'MOCK', 'CALM');

CREATE TYPE "EmotionalTonePreference" AS ENUM ('DIRECT', 'WARM', 'COACH', 'QUIET');

-- ─── New columns on existing tables ─────────────────────────────

-- StudySession — per-session metadata (mood, goal preview, block
-- sequence, warmup retrieval text). Schema in path.ts as SessionMetadata.
ALTER TABLE "study_sessions" ADD COLUMN "metadata" JSONB;

-- SessionQuestion — cached 5-agent Analysis Card payload + GCS sketch URL.
ALTER TABLE "session_questions" ADD COLUMN "analysisJson" JSONB;
ALTER TABLE "session_questions" ADD COLUMN "sketchPngUrl" TEXT;

-- AgentMemory — provenance pointer for the editable Memory page.
ALTER TABLE "agent_memory" ADD COLUMN "provenance" JSONB;

-- ─── Knowledge map snapshots (Pillar 7) ────────────────────────

CREATE TABLE "knowledge_map_snapshots" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "examKeyDateId" TEXT,
    "payload" JSONB NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "knowledge_map_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "knowledge_map_snapshots_studentId_courseId_expiresAt_idx" ON "knowledge_map_snapshots"("studentId", "courseId", "expiresAt");

ALTER TABLE "knowledge_map_snapshots" ADD CONSTRAINT "knowledge_map_snapshots_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_map_snapshots" ADD CONSTRAINT "knowledge_map_snapshots_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Student focus events (Pillar 8) ───────────────────────────

CREATE TABLE "student_focus_events" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT,
    "eventType" TEXT NOT NULL,
    "durationMs" INTEGER,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "student_focus_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "student_focus_events_studentId_occurredAt_idx" ON "student_focus_events"("studentId", "occurredAt" DESC);
CREATE INDEX "student_focus_events_studentId_courseId_occurredAt_idx" ON "student_focus_events"("studentId", "courseId", "occurredAt" DESC);

ALTER TABLE "student_focus_events" ADD CONSTRAINT "student_focus_events_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Cohort response time stats (Pillar 8) ─────────────────────

CREATE TABLE "cohort_response_time_stats" (
    "courseId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "questionType" TEXT NOT NULL,
    "p10Ms" INTEGER NOT NULL,
    "p50Ms" INTEGER NOT NULL,
    "p90Ms" INTEGER NOT NULL,
    "sampleSize" INTEGER NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "cohort_response_time_stats_pkey" PRIMARY KEY ("courseId", "conceptId", "questionType")
);

ALTER TABLE "cohort_response_time_stats" ADD CONSTRAINT "cohort_response_time_stats_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Material engagement events (Pillar 5) ─────────────────────

CREATE TABLE "material_engagement_events" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "chunkId" TEXT,
    "eventType" "MaterialEngagementType" NOT NULL,
    "dwellMs" INTEGER,
    "highlightText" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "material_engagement_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "material_engagement_events_studentId_materialId_occurredAt_idx" ON "material_engagement_events"("studentId", "materialId", "occurredAt" DESC);

ALTER TABLE "material_engagement_events" ADD CONSTRAINT "material_engagement_events_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "material_engagement_events" ADD CONSTRAINT "material_engagement_events_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Lecture moments (Pillar 2) ─────────────────────────────────

CREATE TABLE "lecture_moments" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "type" "LectureMomentType" NOT NULL,
    "timestampMs" INTEGER NOT NULL,
    "context" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lecture_moments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "lecture_moments_studentId_lectureId_timestampMs_idx" ON "lecture_moments"("studentId", "lectureId", "timestampMs");

ALTER TABLE "lecture_moments" ADD CONSTRAINT "lecture_moments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Notebook entries (Pillar 3) ────────────────────────────────

CREATE TABLE "notebook_entries" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "weekIndex" INTEGER NOT NULL,
    "conceptId" TEXT,
    "lineMarkdown" TEXT NOT NULL,
    "source" JSONB NOT NULL,
    "authoredBy" "NotebookAuthorKind" NOT NULL,
    "studentEdited" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "notebook_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notebook_entries_studentId_courseId_weekIndex_deletedAt_idx" ON "notebook_entries"("studentId", "courseId", "weekIndex", "deletedAt");
CREATE INDEX "notebook_entries_studentId_courseId_conceptId_idx" ON "notebook_entries"("studentId", "courseId", "conceptId");

ALTER TABLE "notebook_entries" ADD CONSTRAINT "notebook_entries_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notebook_entries" ADD CONSTRAINT "notebook_entries_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Exam runways (Pillar 6) ────────────────────────────────────

CREATE TABLE "exam_runways" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "examKeyDateId" TEXT NOT NULL,
    "phase" "ExamRunwayPhaseType" NOT NULL DEFAULT 'SURVEY',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estimatedReadiness" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "mockExamPaperId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "exam_runways_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "exam_runways_studentId_examKeyDateId_key" ON "exam_runways"("studentId", "examKeyDateId");
CREATE INDEX "exam_runways_studentId_phase_idx" ON "exam_runways"("studentId", "phase");

ALTER TABLE "exam_runways" ADD CONSTRAINT "exam_runways_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Mock exam papers (Pillar 6) ────────────────────────────────

CREATE TABLE "mock_exam_papers" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "examKeyDateId" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "timeLimit" INTEGER NOT NULL,
    "servedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "scoreOverall" DOUBLE PRECISION,
    "postMortemJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mock_exam_papers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "mock_exam_papers_studentId_examKeyDateId_idx" ON "mock_exam_papers"("studentId", "examKeyDateId");

ALTER TABLE "mock_exam_papers" ADD CONSTRAINT "mock_exam_papers_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Emotional tone settings (Pillar 8) ─────────────────────────

CREATE TABLE "emotional_tone_settings" (
    "studentId" TEXT NOT NULL,
    "preference" "EmotionalTonePreference" NOT NULL DEFAULT 'WARM',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "emotional_tone_settings_pkey" PRIMARY KEY ("studentId")
);

ALTER TABLE "emotional_tone_settings" ADD CONSTRAINT "emotional_tone_settings_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
