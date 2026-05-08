-- Drop the per-user feature gate for Mastery Path v2. v2 is now the canonical
-- /student/mastery-path; the env var NEXT_PUBLIC_MASTERY_PATH_V2 and the
-- isV2Enabled helper have both been removed in the same change.
ALTER TABLE "users" DROP COLUMN IF EXISTS "masteryPathV2";
