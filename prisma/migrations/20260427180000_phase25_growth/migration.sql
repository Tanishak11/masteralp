-- Phase 25 — Materials Growth Flywheel + Coverage Map.
--
-- Additive schema:
--   * material_candidates       — promote-to-material queue (tutor explanations
--                                  with ≥3 helpful ratings + provenance level 1/2)
--   * question_candidates       — promote-to-question queue (Examiner-generated
--                                  novel items with attached IRT seeds)
--   * tutor_message_ratings     — per-(message, student) thumbs up/down so the
--                                  promote-to-material trigger can count distinct
--                                  helpful students.
--   * coverage_maps             — derived per-course view rebuilt nightly. Powers
--                                  get_coverage_gaps() and the coverage-fill cron.
--   * questions.originCandidateId    — provenance back-link
--   * course_materials.originCandidateId — provenance back-link
--
-- New LearningEventType values fire when candidates promote.

CREATE TYPE "MaterialCandidateStatus" AS ENUM (
  'PENDING',
  'APPROVED',
  'REJECTED'
);

CREATE TYPE "QuestionCandidateStatus" AS ENUM (
  'PENDING',
  'AUTO_APPROVED',
  'APPROVED',
  'REJECTED'
);

CREATE TABLE "material_candidates" (
    "id"               TEXT             NOT NULL,
    "courseId"         TEXT             NOT NULL,
    "sourceMessageId"  TEXT,
    "content"          TEXT             NOT NULL,
    "title"            TEXT             NOT NULL,
    "provenanceLevel"  INTEGER          NOT NULL,
    "helpfulRatings"   INTEGER          NOT NULL DEFAULT 0,
    "status"           "MaterialCandidateStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedBy"       TEXT,
    "reviewedAt"       TIMESTAMP(3),
    "promotedMaterialId" TEXT,
    "createdAt"        TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"        TIMESTAMP(3)     NOT NULL,

    CONSTRAINT "material_candidates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "material_candidates_courseId_status_idx"
  ON "material_candidates"("courseId", "status");
CREATE INDEX "material_candidates_sourceMessageId_idx"
  ON "material_candidates"("sourceMessageId");

ALTER TABLE "material_candidates"
  ADD CONSTRAINT "material_candidates_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "material_candidates"
  ADD CONSTRAINT "material_candidates_sourceMessageId_fkey"
  FOREIGN KEY ("sourceMessageId") REFERENCES "tutor_messages"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "material_candidates"
  ADD CONSTRAINT "material_candidates_reviewedBy_fkey"
  FOREIGN KEY ("reviewedBy") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;


CREATE TABLE "question_candidates" (
    "id"                  TEXT             NOT NULL,
    "courseId"            TEXT             NOT NULL,
    "conceptId"           TEXT             NOT NULL,
    "draftQuestion"       JSONB            NOT NULL,
    "criticVerdict"       JSONB,
    "irtSeed"             JSONB,
    "status"              "QuestionCandidateStatus" NOT NULL DEFAULT 'PENDING',
    "responseCount"       INTEGER          NOT NULL DEFAULT 0,
    "lowPriorCorrectCount" INTEGER         NOT NULL DEFAULT 0,
    "autoApprovedAt"      TIMESTAMP(3),
    "manuallyApprovedBy"  TEXT,
    "promotedQuestionId"  TEXT,
    "createdAt"           TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"           TIMESTAMP(3)     NOT NULL,

    CONSTRAINT "question_candidates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "question_candidates_courseId_status_idx"
  ON "question_candidates"("courseId", "status");
CREATE INDEX "question_candidates_conceptId_idx"
  ON "question_candidates"("conceptId");

ALTER TABLE "question_candidates"
  ADD CONSTRAINT "question_candidates_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "question_candidates"
  ADD CONSTRAINT "question_candidates_conceptId_fkey"
  FOREIGN KEY ("conceptId") REFERENCES "concepts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "question_candidates"
  ADD CONSTRAINT "question_candidates_manuallyApprovedBy_fkey"
  FOREIGN KEY ("manuallyApprovedBy") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;


CREATE TABLE "tutor_message_ratings" (
    "id"        TEXT             NOT NULL,
    "messageId" TEXT             NOT NULL,
    "studentId" TEXT             NOT NULL,
    "isHelpful" BOOLEAN          NOT NULL,
    "createdAt" TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutor_message_ratings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tutor_message_ratings_messageId_studentId_key"
  ON "tutor_message_ratings"("messageId", "studentId");
CREATE INDEX "tutor_message_ratings_messageId_idx"
  ON "tutor_message_ratings"("messageId");

ALTER TABLE "tutor_message_ratings"
  ADD CONSTRAINT "tutor_message_ratings_messageId_fkey"
  FOREIGN KEY ("messageId") REFERENCES "tutor_messages"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tutor_message_ratings"
  ADD CONSTRAINT "tutor_message_ratings_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;


CREATE TABLE "coverage_maps" (
    "courseId"   TEXT             NOT NULL,
    "payload"    JSONB            NOT NULL,
    "rebuiltAt"  TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt"  TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"  TIMESTAMP(3)     NOT NULL,

    CONSTRAINT "coverage_maps_pkey" PRIMARY KEY ("courseId")
);

ALTER TABLE "coverage_maps"
  ADD CONSTRAINT "coverage_maps_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;


-- Provenance back-links: promoted candidates carry the originating row's id.
ALTER TABLE "questions"
  ADD COLUMN "originCandidateId" TEXT;
CREATE INDEX "questions_originCandidateId_idx" ON "questions"("originCandidateId");

ALTER TABLE "course_materials"
  ADD COLUMN "originCandidateId" TEXT;
CREATE INDEX "course_materials_originCandidateId_idx"
  ON "course_materials"("originCandidateId");


-- Learning events that fire on promotion. Subscribed by /ops + the
-- Strategist's coverage-aware planning (Phase 25).
ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'MATERIAL_CANDIDATE_PROMOTED';
ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'QUESTION_CANDIDATE_PROMOTED';
ALTER TYPE "LearningEventType"
  ADD VALUE IF NOT EXISTS 'COVERAGE_MAP_REBUILT';
