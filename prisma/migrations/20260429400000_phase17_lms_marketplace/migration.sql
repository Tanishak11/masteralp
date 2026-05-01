-- Phase 17 — LMS Integration (LTI 1.3) + Marketplace MVP.
--
-- Adds:
--   * `lti_platforms` — per-tenant LTI 1.3 platform registration (one
--     row per LMS tenant, e.g. SJSU's Canvas instance). publicKeyUrl is
--     the JWKS endpoint we fetch the platform's signing keys from;
--     ltijs handles the cache + rotation.
--   * `lti_launches` — audit row per LTI launch. Lookup index by
--     (ltiPlatformId, sub) lets subsequent launches match the same User.
--   * `marketplace_listings` — publisher-frozen exports of a course's
--     question bank or concept graph. Soft-unpublish (isActive=false)
--     preserves adoption audit trail.
--   * `marketplace_adoptions` — one row per adoption. Idempotent on
--     (listingId, adoptingCourseId). cloneMetadata stores per-adoption
--     provenance so the UI can show "47 questions copied, 12 concepts
--     remapped".
--   * `Course.ltiContextId` + `Course.ltiPlatformId` (nullable) — link a
--     course to its LMS context. Unique on the pair when ltiContextId
--     is non-null (one course per LMS context per platform).
--   * `Enrollment.ltiUserSub` + `Enrollment.ltiRoles` — snapshot the
--     LTI sub (stable user id) and role list at enrollment time so
--     subsequent launches + roster syncs can reconcile cleanly.
--   * 5 LearningEventType values for LTI launch / roster / grade audit
--     and marketplace publish / adopt audit.
--
-- All additive. Reversible by DROP of new objects + columns. Existing
-- non-LTI courses, enrollments, and users are unaffected.

CREATE TYPE "LtiPlatformType" AS ENUM ('CANVAS', 'BLACKBOARD', 'MOODLE', 'D2L', 'GENERIC');

CREATE TABLE "lti_platforms" (
  "id"           TEXT PRIMARY KEY,
  "universityId" TEXT NOT NULL,
  "type"         "LtiPlatformType" NOT NULL DEFAULT 'GENERIC',
  "displayName"  TEXT NOT NULL,
  "issuer"       TEXT NOT NULL,
  "clientId"     TEXT NOT NULL,
  "deploymentId" TEXT,
  "authLoginUrl" TEXT NOT NULL,
  "authTokenUrl" TEXT NOT NULL,
  "publicKeyUrl" TEXT NOT NULL,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "lti_platforms_universityId_fkey"
    FOREIGN KEY ("universityId") REFERENCES "universities"("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX "lti_platforms_issuer_clientId_key"
  ON "lti_platforms" ("issuer", "clientId");
CREATE INDEX "lti_platforms_universityId_idx"
  ON "lti_platforms" ("universityId");

CREATE TABLE "lti_launches" (
  "id"            TEXT PRIMARY KEY,
  "ltiPlatformId" TEXT NOT NULL,
  "userId"        TEXT NOT NULL,
  "iss"           TEXT NOT NULL,
  "sub"           TEXT NOT NULL,
  "rolesJson"     JSONB NOT NULL DEFAULT '[]',
  "contextId"     TEXT,
  "contextTitle"  TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "lti_launches_ltiPlatformId_fkey"
    FOREIGN KEY ("ltiPlatformId") REFERENCES "lti_platforms"("id") ON DELETE CASCADE,
  CONSTRAINT "lti_launches_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "lti_launches_ltiPlatformId_sub_idx"
  ON "lti_launches" ("ltiPlatformId", "sub");
CREATE INDEX "lti_launches_userId_contextId_idx"
  ON "lti_launches" ("userId", "contextId");

CREATE TYPE "MarketplaceKind" AS ENUM ('QUESTION_BANK', 'CONCEPT_GRAPH');

CREATE TABLE "marketplace_listings" (
  "id"          TEXT PRIMARY KEY,
  "courseId"    TEXT NOT NULL,
  "publishedBy" TEXT NOT NULL,
  "kind"        "MarketplaceKind" NOT NULL,
  "title"       TEXT NOT NULL,
  "description" TEXT,
  "tags"        TEXT[] NOT NULL DEFAULT '{}',
  "payload"     JSONB NOT NULL,
  "isActive"    BOOLEAN NOT NULL DEFAULT TRUE,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "marketplace_listings_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE,
  CONSTRAINT "marketplace_listings_publishedBy_fkey"
    FOREIGN KEY ("publishedBy") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "marketplace_listings_kind_isActive_publishedAt_idx"
  ON "marketplace_listings" ("kind", "isActive", "publishedAt" DESC);
CREATE INDEX "marketplace_listings_publishedBy_idx"
  ON "marketplace_listings" ("publishedBy");
CREATE INDEX "marketplace_listings_courseId_idx"
  ON "marketplace_listings" ("courseId");

CREATE TABLE "marketplace_adoptions" (
  "id"               TEXT PRIMARY KEY,
  "listingId"        TEXT NOT NULL,
  "adoptingCourseId" TEXT NOT NULL,
  "adoptedBy"        TEXT NOT NULL,
  "adoptedAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cloneMetadata"    JSONB NOT NULL DEFAULT '{}',

  CONSTRAINT "marketplace_adoptions_listingId_fkey"
    FOREIGN KEY ("listingId") REFERENCES "marketplace_listings"("id") ON DELETE CASCADE,
  CONSTRAINT "marketplace_adoptions_adoptingCourseId_fkey"
    FOREIGN KEY ("adoptingCourseId") REFERENCES "courses"("id") ON DELETE CASCADE,
  CONSTRAINT "marketplace_adoptions_adoptedBy_fkey"
    FOREIGN KEY ("adoptedBy") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX "marketplace_adoptions_listingId_adoptingCourseId_key"
  ON "marketplace_adoptions" ("listingId", "adoptingCourseId");
CREATE INDEX "marketplace_adoptions_adoptingCourseId_idx"
  ON "marketplace_adoptions" ("adoptingCourseId");

ALTER TABLE "courses"     ADD COLUMN "ltiContextId"  TEXT;
ALTER TABLE "courses"     ADD COLUMN "ltiPlatformId" TEXT;
ALTER TABLE "enrollments" ADD COLUMN "ltiUserSub"    TEXT;
ALTER TABLE "enrollments" ADD COLUMN "ltiRoles"      JSONB;

CREATE UNIQUE INDEX "courses_ltiPlatformId_ltiContextId_key"
  ON "courses" ("ltiPlatformId", "ltiContextId")
  WHERE "ltiContextId" IS NOT NULL;
CREATE INDEX "enrollments_ltiUserSub_idx"
  ON "enrollments" ("ltiUserSub");

ALTER TABLE "courses"
  ADD CONSTRAINT "courses_ltiPlatformId_fkey"
  FOREIGN KEY ("ltiPlatformId") REFERENCES "lti_platforms"("id") ON DELETE SET NULL;

ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'LTI_LAUNCH_RECEIVED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'LTI_ROSTER_SYNCED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'LTI_GRADE_PUSHED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'MARKETPLACE_LISTING_PUBLISHED';
ALTER TYPE "LearningEventType" ADD VALUE IF NOT EXISTS 'MARKETPLACE_LISTING_ADOPTED';
