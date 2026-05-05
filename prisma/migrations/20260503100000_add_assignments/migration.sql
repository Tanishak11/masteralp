-- Hackathon Assignments MVP
--
-- Adds course-scoped assignments, groups, submissions, submission files,
-- and per-student chat history. Reuses the existing `materials` table for
-- file storage/parse/analysis (instructions PDFs and student submission
-- PDFs both pass through it) and the existing `assessments` table for
-- generated quiz drafts (linked back via `assignmentSubmissionId`).
--
-- Apply with: ./scripts/migrate.sh deploy   (production)
-- or:         npx prisma migrate deploy

-- ─── Enums ───────────────────────────────────────────────────────────────

CREATE TYPE "AssignmentStatus" AS ENUM ('DRAFT', 'PUBLISHED');

CREATE TYPE "AssignmentMode" AS ENUM ('INDIVIDUAL', 'GROUP');

CREATE TYPE "GroupCreationMode" AS ENUM ('PROFESSOR_CREATED', 'SELF_ASSIGN', 'AUTO_GENERATED');

CREATE TYPE "AssignmentSubmissionStatus" AS ENUM ('SUBMITTED', 'LOCKED');

-- ─── assignments ─────────────────────────────────────────────────────────

CREATE TABLE "assignments" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructionsText" TEXT NOT NULL DEFAULT '',
    "instructionsMaterialId" TEXT,
    "instructionMaterialVisibleToStudents" BOOLEAN NOT NULL DEFAULT false,
    "dueAt" TIMESTAMP(3),
    "status" "AssignmentStatus" NOT NULL DEFAULT 'DRAFT',
    "mode" "AssignmentMode" NOT NULL DEFAULT 'GROUP',
    "groupCreationMode" "GroupCreationMode",
    "maxGroupSize" INTEGER DEFAULT 6,
    "submissionsLocked" BOOLEAN NOT NULL DEFAULT false,
    "chatEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assignments_instructionsMaterialId_key"
    ON "assignments"("instructionsMaterialId");

CREATE INDEX "assignments_courseId_status_idx"
    ON "assignments"("courseId", "status");

ALTER TABLE "assignments"
    ADD CONSTRAINT "assignments_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assignments"
    ADD CONSTRAINT "assignments_instructionsMaterialId_fkey"
    FOREIGN KEY ("instructionsMaterialId") REFERENCES "materials"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- ─── assignment_groups ───────────────────────────────────────────────────

CREATE TABLE "assignment_groups" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "joinCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_groups_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assignment_groups_joinCode_key"
    ON "assignment_groups"("joinCode");

CREATE INDEX "assignment_groups_assignmentId_idx"
    ON "assignment_groups"("assignmentId");

ALTER TABLE "assignment_groups"
    ADD CONSTRAINT "assignment_groups_assignmentId_fkey"
    FOREIGN KEY ("assignmentId") REFERENCES "assignments"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── assignment_group_members ────────────────────────────────────────────

CREATE TABLE "assignment_group_members" (
    "groupId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_group_members_pkey" PRIMARY KEY ("groupId", "studentId")
);

CREATE INDEX "assignment_group_members_studentId_idx"
    ON "assignment_group_members"("studentId");

ALTER TABLE "assignment_group_members"
    ADD CONSTRAINT "assignment_group_members_groupId_fkey"
    FOREIGN KEY ("groupId") REFERENCES "assignment_groups"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assignment_group_members"
    ADD CONSTRAINT "assignment_group_members_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── assignment_submissions ──────────────────────────────────────────────

CREATE TABLE "assignment_submissions" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "submitterId" TEXT NOT NULL,
    "groupId" TEXT,
    "status" "AssignmentSubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assignment_submissions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assignment_submissions_groupId_key"
    ON "assignment_submissions"("groupId");

CREATE UNIQUE INDEX "uniq_assignment_individual_submission"
    ON "assignment_submissions"("assignmentId", "submitterId");

CREATE INDEX "assignment_submissions_assignmentId_idx"
    ON "assignment_submissions"("assignmentId");

ALTER TABLE "assignment_submissions"
    ADD CONSTRAINT "assignment_submissions_assignmentId_fkey"
    FOREIGN KEY ("assignmentId") REFERENCES "assignments"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assignment_submissions"
    ADD CONSTRAINT "assignment_submissions_submitterId_fkey"
    FOREIGN KEY ("submitterId") REFERENCES "users"("id")
    ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "assignment_submissions"
    ADD CONSTRAINT "assignment_submissions_groupId_fkey"
    FOREIGN KEY ("groupId") REFERENCES "assignment_groups"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- ─── assignment_submission_files ─────────────────────────────────────────

CREATE TABLE "assignment_submission_files" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_submission_files_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assignment_submission_files_materialId_key"
    ON "assignment_submission_files"("materialId");

CREATE INDEX "assignment_submission_files_submissionId_idx"
    ON "assignment_submission_files"("submissionId");

ALTER TABLE "assignment_submission_files"
    ADD CONSTRAINT "assignment_submission_files_submissionId_fkey"
    FOREIGN KEY ("submissionId") REFERENCES "assignment_submissions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assignment_submission_files"
    ADD CONSTRAINT "assignment_submission_files_materialId_fkey"
    FOREIGN KEY ("materialId") REFERENCES "materials"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── assignment_chat_messages ────────────────────────────────────────────

CREATE TABLE "assignment_chat_messages" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_chat_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "assignment_chat_messages_assignmentId_userId_createdAt_idx"
    ON "assignment_chat_messages"("assignmentId", "userId", "createdAt");

ALTER TABLE "assignment_chat_messages"
    ADD CONSTRAINT "assignment_chat_messages_assignmentId_fkey"
    FOREIGN KEY ("assignmentId") REFERENCES "assignments"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assignment_chat_messages"
    ADD CONSTRAINT "assignment_chat_messages_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── assessments: assignmentSubmissionId back-reference ──────────────────

ALTER TABLE "assessments"
    ADD COLUMN "assignmentSubmissionId" TEXT;

CREATE INDEX "assessments_assignmentSubmissionId_idx"
    ON "assessments"("assignmentSubmissionId");

ALTER TABLE "assessments"
    ADD CONSTRAINT "assessments_assignmentSubmissionId_fkey"
    FOREIGN KEY ("assignmentSubmissionId") REFERENCES "assignment_submissions"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
