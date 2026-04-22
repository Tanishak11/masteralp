-- New role for MasterAlp internal team (cross-tenant access to /ops/*,
-- can delete UNIVERSITY_ADMIN accounts which the admins themselves cannot).

ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'MASTERALP_STAFF';

-- Persist admin-action events so /ops/audit can read them (today they only
-- go to logger.warn). Also add CLASS_REVIEW_GENERATED so /ops/usage can
-- track feature adoption for the Class Review feature.

ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'USER_ARCHIVED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'USER_RESTORED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'USER_DELETED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'USER_STAFF_GRANTED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'USER_STAFF_REVOKED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'CLASS_REVIEW_GENERATED';
