/**
 * Generate an initial flashcard deck for every concept in a course.
 *
 * Usage:
 *   npx tsx scripts/seed-flashcards-for-course.ts <courseId> [count=5]
 *
 * Each concept gets up to `count` AI-generated cards grounded in the
 * course's uploaded materials. Idempotent — skips concepts that already
 * have ≥ count cards. Run once per course at pilot setup time.
 */

import { db } from "../src/lib/db";
import { generateFlashcardsForConcept } from "../src/lib/services/flashcard-generator";

async function main() {
  const [courseId, countArg] = process.argv.slice(2);
  if (!courseId) {
    console.error("Usage: npx tsx scripts/seed-flashcards-for-course.ts <courseId> [count=5]");
    process.exit(1);
  }
  const count = countArg ? Math.max(1, Math.min(15, parseInt(countArg, 10))) : 5;

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true, professorId: true },
  });
  if (!course) {
    console.error(`Course ${courseId} not found`);
    process.exit(1);
  }

  const concepts = await db.concept.findMany({
    where: { courseId },
    select: { id: true, name: true },
    orderBy: { sortOrder: "asc" },
  });

  console.log(
    `Seeding ${concepts.length} concept${concepts.length === 1 ? "" : "s"} for "${course.title}" (${count} cards each)…\n`,
  );

  let total = 0;
  for (const c of concepts) {
    process.stdout.write(`  ${c.name}… `);
    try {
      const res = await generateFlashcardsForConcept({
        conceptId: c.id,
        studentId: course.professorId, // audit trail attribution
        count,
      });
      console.log(`+${res.created} cards`);
      total += res.created;
    } catch (err) {
      console.log(`FAILED: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  console.log(`\nDone. Created ${total} flashcards total.`);
  await db.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await db.$disconnect();
  process.exit(1);
});
