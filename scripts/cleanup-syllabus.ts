import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

async function main() {
  const adapter = new PrismaPg(process.env.DATABASE_URL!);
  const db = new PrismaClient({ adapter });

  const courseId = process.argv[2];
  if (!courseId) {
    console.error("Usage: tsx scripts/cleanup-syllabus.ts <courseId>");
    process.exit(1);
  }

  const before = await db.syllabus.findMany({
    where: { courseId },
    select: {
      id: true,
      courseId: true,
      parseStatus: true,
      title: true,
      createdAt: true,
      parseError: true,
    },
  });
  console.log("Syllabi for course", courseId, "before cleanup:", before);

  const deleted = await db.syllabus.deleteMany({
    where: {
      courseId,
      parseStatus: { in: ["PARSING", "FAILED", "PENDING"] },
    },
  });
  console.log("Deleted count:", deleted.count);

  await db.$disconnect();
}

main().catch((err) => {
  console.error("Cleanup failed:", err);
  process.exit(1);
});
