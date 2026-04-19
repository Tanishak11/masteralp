-- Syllabus-driven course skeleton: enums, models, junctions.
-- Purely additive — every new column on existing tables is nullable, every
-- new FK uses ON DELETE SET NULL so removing a Syllabus doesn't cascade into
-- unrelated rows.

-- ─── ENUMS ───────────────────────────────────────────────────────────────────

DO $$ BEGIN
  CREATE TYPE "SyllabusSourceType" AS ENUM ('UPLOADED_FILE', 'PASTED_TEXT', 'MANUAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SyllabusParseStatus" AS ENUM ('PENDING', 'PARSING', 'READY', 'FAILED', 'NEEDS_REVIEW');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SyllabusKeyDateType" AS ENUM (
    'EXAM', 'MIDTERM', 'FINAL', 'ASSIGNMENT_DUE', 'PROJECT_DUE',
    'HOLIDAY', 'BREAK', 'DROP_DEADLINE', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SyllabusLessonKind" AS ENUM (
    'LECTURE', 'DISCUSSION', 'LAB', 'RECITATION',
    'EXAM', 'HOLIDAY', 'REVIEW', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── TABLES ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS "syllabi" (
  "id"                 TEXT PRIMARY KEY,
  "courseId"           TEXT NOT NULL UNIQUE,
  "title"              TEXT NOT NULL,
  "description"        TEXT,
  "termStartDate"      TIMESTAMP(3) NOT NULL,
  "termEndDate"        TIMESTAMP(3) NOT NULL,
  "weekStartsOn"       INTEGER NOT NULL DEFAULT 1,
  "timeZone"           TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  "sourceType"         "SyllabusSourceType" NOT NULL,
  "sourceMaterialId"   TEXT,
  "sourceRawText"      TEXT,
  "parseStatus"        "SyllabusParseStatus" NOT NULL DEFAULT 'PENDING',
  "parseError"         TEXT,
  "parseVersion"       INTEGER NOT NULL DEFAULT 0,
  "parseModel"         TEXT,
  "isPublished"        BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabi_courseId_fkey"         FOREIGN KEY ("courseId")         REFERENCES "courses"("id")   ON DELETE CASCADE,
  CONSTRAINT "syllabi_sourceMaterialId_fkey" FOREIGN KEY ("sourceMaterialId") REFERENCES "materials"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "syllabi_parseStatus_idx" ON "syllabi"("parseStatus");

CREATE TABLE IF NOT EXISTS "syllabus_weeks" (
  "id"         TEXT PRIMARY KEY,
  "syllabusId" TEXT NOT NULL,
  "weekNumber" INTEGER NOT NULL,
  "startDate"  TIMESTAMP(3) NOT NULL,
  "endDate"    TIMESTAMP(3) NOT NULL,
  "title"      TEXT,
  "theme"      TEXT,
  "isBreak"    BOOLEAN NOT NULL DEFAULT FALSE,
  "sortOrder"  INTEGER NOT NULL DEFAULT 0,
  "notesMd"    TEXT,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabus_weeks_syllabusId_fkey" FOREIGN KEY ("syllabusId") REFERENCES "syllabi"("id") ON DELETE CASCADE,
  CONSTRAINT "syllabus_weeks_syllabusId_weekNumber_key" UNIQUE ("syllabusId", "weekNumber")
);

CREATE INDEX IF NOT EXISTS "syllabus_weeks_syllabusId_startDate_idx" ON "syllabus_weeks"("syllabusId", "startDate");

CREATE TABLE IF NOT EXISTS "syllabus_lessons" (
  "id"                 TEXT PRIMARY KEY,
  "syllabusId"         TEXT NOT NULL,
  "weekId"             TEXT NOT NULL,
  "lessonNumber"       INTEGER NOT NULL,
  "globalLessonNumber" INTEGER,
  "kind"               "SyllabusLessonKind" NOT NULL DEFAULT 'LECTURE',
  "title"              TEXT NOT NULL,
  "summary"            TEXT,
  "scheduledAt"        TIMESTAMP(3),
  "durationMinutes"    INTEGER,
  "sortOrder"          INTEGER NOT NULL DEFAULT 0,
  "notesMd"            TEXT,
  "createdAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabus_lessons_syllabusId_fkey" FOREIGN KEY ("syllabusId") REFERENCES "syllabi"("id")        ON DELETE CASCADE,
  CONSTRAINT "syllabus_lessons_weekId_fkey"     FOREIGN KEY ("weekId")     REFERENCES "syllabus_weeks"("id") ON DELETE CASCADE,
  CONSTRAINT "syllabus_lessons_weekId_lessonNumber_key" UNIQUE ("weekId", "lessonNumber")
);

CREATE INDEX IF NOT EXISTS "syllabus_lessons_syllabusId_scheduledAt_idx" ON "syllabus_lessons"("syllabusId", "scheduledAt");

CREATE TABLE IF NOT EXISTS "syllabus_lesson_topics" (
  "id"             TEXT PRIMARY KEY,
  "lessonId"       TEXT NOT NULL,
  "topicId"        TEXT,
  "extractedName"  TEXT NOT NULL,
  "linkSource"     "LinkSource" NOT NULL DEFAULT 'UNLINKED',
  "linkConfidence" DOUBLE PRECISION,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabus_lesson_topics_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "syllabus_lessons"("id") ON DELETE CASCADE,
  CONSTRAINT "syllabus_lesson_topics_topicId_fkey"  FOREIGN KEY ("topicId")  REFERENCES "topics"("id")           ON DELETE SET NULL,
  CONSTRAINT "syllabus_lesson_topics_lessonId_extractedName_key" UNIQUE ("lessonId", "extractedName")
);

CREATE INDEX IF NOT EXISTS "syllabus_lesson_topics_topicId_idx"    ON "syllabus_lesson_topics"("topicId");
CREATE INDEX IF NOT EXISTS "syllabus_lesson_topics_linkSource_idx" ON "syllabus_lesson_topics"("linkSource");

CREATE TABLE IF NOT EXISTS "syllabus_lesson_concepts" (
  "id"             TEXT PRIMARY KEY,
  "lessonId"       TEXT NOT NULL,
  "conceptId"      TEXT,
  "extractedName"  TEXT NOT NULL,
  "linkSource"     "LinkSource" NOT NULL DEFAULT 'UNLINKED',
  "linkConfidence" DOUBLE PRECISION,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabus_lesson_concepts_lessonId_fkey"  FOREIGN KEY ("lessonId")  REFERENCES "syllabus_lessons"("id") ON DELETE CASCADE,
  CONSTRAINT "syllabus_lesson_concepts_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id")         ON DELETE SET NULL,
  CONSTRAINT "syllabus_lesson_concepts_lessonId_extractedName_key" UNIQUE ("lessonId", "extractedName")
);

CREATE INDEX IF NOT EXISTS "syllabus_lesson_concepts_conceptId_idx"  ON "syllabus_lesson_concepts"("conceptId");
CREATE INDEX IF NOT EXISTS "syllabus_lesson_concepts_linkSource_idx" ON "syllabus_lesson_concepts"("linkSource");

CREATE TABLE IF NOT EXISTS "syllabus_lesson_objectives" (
  "id"             TEXT PRIMARY KEY,
  "lessonId"       TEXT NOT NULL,
  "objectiveId"    TEXT,
  "extractedName"  TEXT NOT NULL,
  "linkSource"     "LinkSource" NOT NULL DEFAULT 'UNLINKED',
  "linkConfidence" DOUBLE PRECISION,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabus_lesson_objectives_lessonId_fkey"    FOREIGN KEY ("lessonId")    REFERENCES "syllabus_lessons"("id")    ON DELETE CASCADE,
  CONSTRAINT "syllabus_lesson_objectives_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "learning_objectives"("id") ON DELETE SET NULL,
  CONSTRAINT "syllabus_lesson_objectives_lessonId_extractedName_key" UNIQUE ("lessonId", "extractedName")
);

CREATE INDEX IF NOT EXISTS "syllabus_lesson_objectives_objectiveId_idx" ON "syllabus_lesson_objectives"("objectiveId");
CREATE INDEX IF NOT EXISTS "syllabus_lesson_objectives_linkSource_idx"  ON "syllabus_lesson_objectives"("linkSource");

CREATE TABLE IF NOT EXISTS "syllabus_key_dates" (
  "id"           TEXT PRIMARY KEY,
  "syllabusId"   TEXT NOT NULL,
  "weekId"       TEXT,
  "type"         "SyllabusKeyDateType" NOT NULL,
  "title"        TEXT NOT NULL,
  "description"  TEXT,
  "date"         TIMESTAMP(3) NOT NULL,
  "endDate"      TIMESTAMP(3),
  "assessmentId" TEXT,
  "sortOrder"    INTEGER NOT NULL DEFAULT 0,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "syllabus_key_dates_syllabusId_fkey"   FOREIGN KEY ("syllabusId")   REFERENCES "syllabi"("id")         ON DELETE CASCADE,
  CONSTRAINT "syllabus_key_dates_weekId_fkey"       FOREIGN KEY ("weekId")       REFERENCES "syllabus_weeks"("id")  ON DELETE SET NULL,
  CONSTRAINT "syllabus_key_dates_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id")     ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "syllabus_key_dates_syllabusId_date_idx" ON "syllabus_key_dates"("syllabusId", "date");
CREATE INDEX IF NOT EXISTS "syllabus_key_dates_assessmentId_idx"    ON "syllabus_key_dates"("assessmentId");

-- ─── MATERIAL ↔ LESSON FK (additive column) ─────────────────────────────────

ALTER TABLE "materials"
  ADD COLUMN IF NOT EXISTS "syllabusLessonId" TEXT;

DO $$ BEGIN
  ALTER TABLE "materials"
    ADD CONSTRAINT "materials_syllabusLessonId_fkey"
    FOREIGN KEY ("syllabusLessonId") REFERENCES "syllabus_lessons"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "materials_syllabusLessonId_idx" ON "materials"("syllabusLessonId");
