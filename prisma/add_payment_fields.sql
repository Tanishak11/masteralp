-- Surgical DDL for the Stripe subscription module.
-- Safe to re-run: uses IF NOT EXISTS / duplicate_object guards.
-- Applied via `npx prisma db execute --file prisma/add_payment_fields.sql`.

-- 1. PaymentStatus enum
DO $$ BEGIN
  CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID', 'CANCELLED', 'EXEMPT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. User columns
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN IF NOT EXISTS "stripeCustomerId" TEXT,
  ADD COLUMN IF NOT EXISTS "stripeSubscriptionId" TEXT,
  ADD COLUMN IF NOT EXISTS "subscriptionStartedAt" TIMESTAMP(3);

-- 3. Unique indexes (NULL-safe — many users will have no Stripe IDs)
CREATE UNIQUE INDEX IF NOT EXISTS "users_stripeCustomerId_key"
  ON "users" ("stripeCustomerId");
CREATE UNIQUE INDEX IF NOT EXISTS "users_stripeSubscriptionId_key"
  ON "users" ("stripeSubscriptionId");

-- 4. Grandfather demo accounts and institutional admins.
-- Real pilot users stay UNPAID and hit the paywall on next login.
UPDATE "users"
   SET "paymentStatus" = 'EXEMPT'
 WHERE email LIKE '%@demo.edu'
    OR role = 'UNIVERSITY_ADMIN';
