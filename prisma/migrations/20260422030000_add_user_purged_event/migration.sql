-- Add USER_PURGED event for cascade-delete audit trail from /ops/users.
ALTER TYPE "LearningEventType" ADD VALUE 'USER_PURGED';
