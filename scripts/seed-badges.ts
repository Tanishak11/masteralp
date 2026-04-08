import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { BADGE_DEFINITIONS } from "../src/lib/types/gamification";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const adapter = new PrismaPg(connectionString);
  const db = new PrismaClient({ adapter });

  console.log("Seeding badges...");

  for (const badge of BADGE_DEFINITIONS) {
    await db.badge.upsert({
      where: { slug: badge.slug },
      update: {
        name: badge.name,
        description: badge.description,
        category: badge.category as "CALIBRATION" | "RECOVERY" | "CONSISTENCY" | "MASTERY" | "RETAKE" | "MATERIAL",
        iconName: badge.iconName,
        threshold: badge.threshold as Record<string, number>,
      },
      create: {
        slug: badge.slug,
        name: badge.name,
        description: badge.description,
        category: badge.category as "CALIBRATION" | "RECOVERY" | "CONSISTENCY" | "MASTERY" | "RETAKE" | "MATERIAL",
        iconName: badge.iconName,
        threshold: badge.threshold as Record<string, number>,
      },
    });
    console.log(`  ✓ ${badge.name}`);
  }

  console.log(`\nSeeded ${BADGE_DEFINITIONS.length} badges.`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error("Badge seed failed:", e);
  process.exit(1);
});
