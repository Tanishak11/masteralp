import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

async function main() {
  const adapter = new PrismaPg(process.env.DATABASE_URL!);
  const db = new PrismaClient({ adapter });

  const courseId = process.argv[2];
  if (!courseId) {
    console.error("Usage: tsx scripts/inspect-syllabus.ts <courseId>");
    process.exit(1);
  }

  const syllabus = await db.syllabus.findUnique({
    where: { courseId },
    include: {
      weeks: {
        orderBy: { weekNumber: "asc" },
        include: {
          lessons: {
            orderBy: { lessonNumber: "asc" },
            include: {
              topics: true,
              concepts: true,
              objectives: true,
            },
          },
        },
      },
      keyDates: { orderBy: { date: "asc" } },
    },
  });

  if (!syllabus) {
    console.log("No syllabus for course", courseId);
    await db.$disconnect();
    return;
  }

  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`Syllabus: ${syllabus.title}`);
  console.log(`Status:   ${syllabus.parseStatus}    Published: ${syllabus.isPublished}`);
  console.log(`Term:     ${syllabus.termStartDate.toISOString().slice(0, 10)} → ${syllabus.termEndDate.toISOString().slice(0, 10)}`);
  console.log(`Weeks:    ${syllabus.weeks.length}    KeyDates: ${syllabus.keyDates.length}`);
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

  let totalLessons = 0;
  let totalTopics = 0;
  let totalConcepts = 0;
  let totalObjectives = 0;
  let unlinkedTopics = 0;
  let unlinkedConcepts = 0;
  let unlinkedObjectives = 0;
  let linkedTopics = 0;
  let linkedConcepts = 0;
  let linkedObjectives = 0;

  for (const w of syllabus.weeks) {
    console.log(`\nWeek ${w.weekNumber}: ${w.title ?? "(untitled)"}${w.isBreak ? " [BREAK]" : ""}`);
    console.log(`  ${w.startDate.toISOString().slice(0, 10)} → ${w.endDate.toISOString().slice(0, 10)}`);
    for (const l of w.lessons) {
      totalLessons++;
      totalTopics += l.topics.length;
      totalConcepts += l.concepts.length;
      totalObjectives += l.objectives.length;
      unlinkedTopics += l.topics.filter((t) => t.linkSource === "UNLINKED").length;
      unlinkedConcepts += l.concepts.filter((c) => c.linkSource === "UNLINKED").length;
      unlinkedObjectives += l.objectives.filter((o) => o.linkSource === "UNLINKED").length;
      linkedTopics += l.topics.filter((t) => t.linkSource !== "UNLINKED").length;
      linkedConcepts += l.concepts.filter((c) => c.linkSource !== "UNLINKED").length;
      linkedObjectives += l.objectives.filter((o) => o.linkSource !== "UNLINKED").length;
      console.log(`    #${l.lessonNumber} (${l.kind}) — ${l.title}`);
    }
  }

  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`Summary: ${totalLessons} lessons`);
  console.log(`  Topics:     ${totalTopics} total  (linked=${linkedTopics}, unlinked=${unlinkedTopics})`);
  console.log(`  Concepts:   ${totalConcepts} total  (linked=${linkedConcepts}, unlinked=${unlinkedConcepts})`);
  console.log(`  Objectives: ${totalObjectives} total  (linked=${linkedObjectives}, unlinked=${unlinkedObjectives})`);

  if (syllabus.keyDates.length > 0) {
    console.log("\nKey dates:");
    for (const kd of syllabus.keyDates) {
      console.log(`  ${kd.date.toISOString().slice(0, 10)}  ${kd.type.padEnd(14)}  ${kd.title}`);
    }
  }

  await db.$disconnect();
}

main().catch((err) => {
  console.error("Failed:", err);
  process.exit(1);
});
