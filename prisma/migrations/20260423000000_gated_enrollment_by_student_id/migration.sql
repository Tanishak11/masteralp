-- Gated enrollment by student ID
--
-- Adds:
--   * EnrollmentStatus enum (APPROVED | PENDING_REVIEW | DENIED)
--   * User.studentId — nullable external institutional ID
--   * Enrollment.status — default APPROVED so every existing row is
--     grandfathered and existing queries continue to work unchanged.
--   * course_roster_entries — per-course allowlist of approved IDs.
--     A course is "gated" iff at least one entry exists for it.
--
-- All additive / nullable / defaulted, so safe to roll forward.
-- Idempotent (IF NOT EXISTS / DO blocks) so safe to re-apply.

-- 1. EnrollmentStatus enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'EnrollmentStatus') THEN
    CREATE TYPE "EnrollmentStatus" AS ENUM ('APPROVED', 'PENDING_REVIEW', 'DENIED');
  END IF;
END$$;

-- 2. User.studentId
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "studentId" TEXT;
CREATE INDEX IF NOT EXISTS "users_studentId_idx" ON "users"("studentId");

-- 3. Enrollment.status
ALTER TABLE "enrollments"
  ADD COLUMN IF NOT EXISTS "status" "EnrollmentStatus" NOT NULL DEFAULT 'APPROVED';
CREATE INDEX IF NOT EXISTS "enrollments_courseId_status_idx"
  ON "enrollments"("courseId", "status");

-- 4. course_roster_entries
CREATE TABLE IF NOT EXISTS "course_roster_entries" (
  "id"        TEXT NOT NULL,
  "courseId"  TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "addedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "course_roster_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "course_roster_entries_courseId_studentId_key"
  ON "course_roster_entries"("courseId", "studentId");
CREATE INDEX IF NOT EXISTS "course_roster_entries_courseId_idx"
  ON "course_roster_entries"("courseId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'course_roster_entries_courseId_fkey'
  ) THEN
    ALTER TABLE "course_roster_entries"
      ADD CONSTRAINT "course_roster_entries_courseId_fkey"
      FOREIGN KEY ("courseId") REFERENCES "courses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'course_roster_entries_addedById_fkey'
  ) THEN
    ALTER TABLE "course_roster_entries"
      ADD CONSTRAINT "course_roster_entries_addedById_fkey"
      FOREIGN KEY ("addedById") REFERENCES "users"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END$$;
