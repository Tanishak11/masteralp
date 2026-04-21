-- Study-tab revamp: spaced-repetition flashcards + worked examples.
-- Flashcards hold content (front/back per concept); reviews hold per-
-- student SM-2 scheduling state. Worked examples are AI-generated step-
-- by-step problems cached per (concept, student).

-- ── ENUM ────────────────────────────────────────────────────────────────
CREATE TYPE "FlashcardSource" AS ENUM ('AI_GENERATED', 'PROFESSOR', 'SYSTEM');

-- ── flashcards ──────────────────────────────────────────────────────────
CREATE TABLE "flashcards" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "conceptId" TEXT,
    "front" TEXT NOT NULL,
    "back" TEXT NOT NULL,
    "source" "FlashcardSource" NOT NULL DEFAULT 'AI_GENERATED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flashcards_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "flashcards_courseId_idx" ON "flashcards"("courseId");
CREATE INDEX "flashcards_conceptId_idx" ON "flashcards"("conceptId");

ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_conceptId_fkey"
    FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── flashcard_reviews (per-student schedule) ───────────────────────────
CREATE TABLE "flashcard_reviews" (
    "id" TEXT NOT NULL,
    "flashcardId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "easeFactor" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "intervalDays" INTEGER NOT NULL DEFAULT 0,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "lastReviewedAt" TIMESTAMP(3),
    "lastGrade" INTEGER,

    CONSTRAINT "flashcard_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "flashcard_reviews_flashcardId_studentId_key"
    ON "flashcard_reviews"("flashcardId", "studentId");
CREATE INDEX "flashcard_reviews_studentId_dueAt_idx"
    ON "flashcard_reviews"("studentId", "dueAt");

ALTER TABLE "flashcard_reviews" ADD CONSTRAINT "flashcard_reviews_flashcardId_fkey"
    FOREIGN KEY ("flashcardId") REFERENCES "flashcards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "flashcard_reviews" ADD CONSTRAINT "flashcard_reviews_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── worked_examples (per-concept per-student, regenerable) ─────────────
CREATE TABLE "worked_examples" (
    "id" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "problem" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "finalAnswer" TEXT,
    "whyItWorks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "worked_examples_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "worked_examples_conceptId_studentId_key"
    ON "worked_examples"("conceptId", "studentId");

ALTER TABLE "worked_examples" ADD CONSTRAINT "worked_examples_conceptId_fkey"
    FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "worked_examples" ADD CONSTRAINT "worked_examples_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
