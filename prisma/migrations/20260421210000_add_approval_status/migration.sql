-- Admin-approval workflow for new PROFESSOR signups.
-- Existing rows are grandfathered to APPROVED via the NOT NULL DEFAULT.

CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "users"
  ADD COLUMN "approvalStatus" "ApprovalStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "approvalActedAt" TIMESTAMP(3),
  ADD COLUMN "approvalActedBy" TEXT,
  ADD COLUMN "approvalReason" TEXT;

CREATE INDEX "users_approvalStatus_role_idx" ON "users"("approvalStatus", "role");

-- Extend the LearningEventType enum with the two new admin-action events.
ALTER TYPE "LearningEventType" ADD VALUE 'PROFESSOR_APPROVED';
ALTER TYPE "LearningEventType" ADD VALUE 'PROFESSOR_REJECTED';
