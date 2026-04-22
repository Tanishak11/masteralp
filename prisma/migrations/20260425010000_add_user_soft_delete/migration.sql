-- Soft-delete marker for User. Set by admin archive action; blocks sign-in
-- and hides the user from admin lists. Preserving the row (vs hard delete)
-- keeps FK references to this user's data (attempts, grades, courses) intact.

ALTER TABLE "users" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "deletedBy" TEXT;
CREATE INDEX "users_deletedAt_idx" ON "users"("deletedAt");
