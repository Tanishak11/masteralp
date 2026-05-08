/**
 * One-shot admin override: mark a user's email as verified so they can log
 * in without clicking the confirmation link. Used for pilot onboarding.
 *
 * Usage: npx tsx scripts/verify-user-email.ts <email>
 *
 * Implementation: emailVerifiedAt lives inside User.preferences (JSON,
 * see src/lib/auth.ts:43). We deep-merge so we don't blow away other prefs.
 */
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("usage: npx tsx scripts/verify-user-email.ts <email>");
    process.exit(1);
  }

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const db = new PrismaClient({ adapter });
  try {
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, email: true, preferences: true, name: true },
    });

    if (!user) {
      console.error(`✖ no user found with email: ${email}`);
      process.exit(2);
    }

    const current =
      user.preferences && typeof user.preferences === "object" && !Array.isArray(user.preferences)
        ? (user.preferences as Record<string, unknown>)
        : {};

    if (typeof current.emailVerifiedAt === "string" && current.emailVerifiedAt) {
      console.log(`• already verified at ${current.emailVerifiedAt} — no-op`);
      console.log(`  user: ${user.email} (${user.name ?? "—"}, id=${user.id})`);
      return;
    }

    const verifiedAt = new Date().toISOString();
    const next = { ...current, emailVerifiedAt: verifiedAt };
    // Clear any pending verification token so resend flow doesn't re-fire.
    delete (next as Record<string, unknown>).emailVerificationToken;
    delete (next as Record<string, unknown>).emailVerificationTokenExpiresAt;

    await db.user.update({
      where: { id: user.id },
      data: { preferences: next as object },
    });

    console.log(`✓ verified ${user.email} (${user.name ?? "—"}, id=${user.id}) at ${verifiedAt}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
