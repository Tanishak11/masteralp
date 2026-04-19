-- Graded deliverables: extend SyllabusKeyDate with rubric/weight/spec/skills
-- fields, add per-keydate topic/concept junctions, add course-level
-- gradeBreakdown JSON on Syllabus. Purely additive — existing rows remain
-- valid (new columns default to null/false).

-- ─── Extend syllabus_key_dates ──────────────────────────────────────────────

ALTER TABLE "syllabus_key_dates"
  ADD COLUMN IF NOT EXISTS "gradeWeight"     DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "weightDisplay"   TEXT,
  ADD COLUMN IF NOT EXISTS "specText"        TEXT,
  ADD COLUMN IF NOT EXISTS "rubricCriteria"  JSONB,
  ADD COLUMN IF NOT EXISTS "skillsRequired"  JSONB,
  ADD COLUMN IF NOT EXISTS "partnerMode"     TEXT,
  ADD COLUMN IF NOT EXISTS "estimatedHours"  INTEGER,
  ADD COLUMN IF NOT EXISTS "isGraded"        BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS "syllabus_key_dates_syllabusId_isGraded_date_idx"
  ON "syllabus_key_dates"("syllabusId", "isGraded", "date");

-- Backfill isGraded for already-parsed rows so reparse isn't required just
-- to turn on student-side consumers.
UPDATE "syllabus_key_dates"
SET "isGraded" = TRUE
WHERE "type" IN ('EXAM', 'MIDTERM', 'FINAL', 'ASSIGNMENT_DUE', 'PROJECT_DUE')
  AND "isGraded" = FALSE;

-- ─── Extend syllabi ─────────────────────────────────────────────────────────

ALTER TABLE "syllabi"
  ADD COLUMN IF NOT EXISTS "gradeBreakdown" JSONB;

-- ─── New junction: syllabus_key_date_topics ─────────────────────────────────

CREATE TABLE IF NOT EXISTS "syllabus_key_date_topics" (
  "id"             TEXT PRIMARY KEY,
  "keyDateId"      TEXT NOT NULL,
  "topicId"        TEXT,
  "extractedName"  TEXT NOT NULL,
  "linkSource"     "LinkSource" NOT NULL DEFAULT 'UNLINKED',
  "linkConfidence" DOUBLE PRECISION,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabus_key_date_topics_keyDateId_fkey"
    FOREIGN KEY ("keyDateId") REFERENCES "syllabus_key_dates"("id") ON DELETE CASCADE,
  CONSTRAINT "syllabus_key_date_topics_topicId_fkey"
    FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE SET NULL,
  CONSTRAINT "syllabus_key_date_topics_keyDateId_extractedName_key"
    UNIQUE ("keyDateId", "extractedName")
);

CREATE INDEX IF NOT EXISTS "syllabus_key_date_topics_topicId_idx"
  ON "syllabus_key_date_topics"("topicId");
CREATE INDEX IF NOT EXISTS "syllabus_key_date_topics_linkSource_idx"
  ON "syllabus_key_date_topics"("linkSource");

-- ─── New junction: syllabus_key_date_concepts ───────────────────────────────

CREATE TABLE IF NOT EXISTS "syllabus_key_date_concepts" (
  "id"             TEXT PRIMARY KEY,
  "keyDateId"      TEXT NOT NULL,
  "conceptId"      TEXT,
  "extractedName"  TEXT NOT NULL,
  "linkSource"     "LinkSource" NOT NULL DEFAULT 'UNLINKED',
  "linkConfidence" DOUBLE PRECISION,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabus_key_date_concepts_keyDateId_fkey"
    FOREIGN KEY ("keyDateId") REFERENCES "syllabus_key_dates"("id") ON DELETE CASCADE,
  CONSTRAINT "syllabus_key_date_concepts_conceptId_fkey"
    FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE SET NULL,
  CONSTRAINT "syllabus_key_date_concepts_keyDateId_extractedName_key"
    UNIQUE ("keyDateId", "extractedName")
);

CREATE INDEX IF NOT EXISTS "syllabus_key_date_concepts_conceptId_idx"
  ON "syllabus_key_date_concepts"("conceptId");
CREATE INDEX IF NOT EXISTS "syllabus_key_date_concepts_linkSource_idx"
  ON "syllabus_key_date_concepts"("linkSource");
