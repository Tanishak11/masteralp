import { db } from "@/lib/db";
import { pathPlannerOutputSchema } from "@/lib/agents/definitions/path-planner";

/**
 * Compact per-turn context the tutor agents see at the top of every chat.
 * Keeps the model anchored to the same plan the student is staring at on
 * /today and to their lowest-mastery concepts and most recent insights about
 * how they study.
 *
 * Three parallel reads, each tightly bounded — never grows with course size.
 * Returns an empty string if no useful context exists yet (cold-start).
 */
export async function buildTutorStudentContext(opts: {
  studentId: string;
  courseId: string;
}): Promise<string> {
  const { studentId, courseId } = opts;

  const [cacheRow, weakest, memories] = await Promise.all([
    db.pathPlanCache.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
      select: { payload: true },
    }),
    db.conceptMastery.findMany({
      where: { studentId, courseId },
      orderBy: { score: "asc" },
      take: 3,
      select: {
        score: true,
        concept: { select: { name: true } },
      },
    }),
    db.agentMemory.findMany({
      where: {
        studentId,
        OR: [{ courseId }, { courseId: null }],
        deletedAt: null,
        type: { in: ["PREFERENCE", "MISCONCEPTION", "GOAL"] },
      },
      orderBy: { updatedAt: "desc" },
      take: 3,
      select: { type: true, content: true },
    }),
  ]);

  const sections: string[] = [];

  if (cacheRow?.payload) {
    const parsed = pathPlannerOutputSchema.safeParse(cacheRow.payload);
    if (parsed.success) {
      const a = parsed.data.bestNextAction;
      sections.push(
        `Today's recommended next action (${a.kind}, ~${a.estimatedMinutes} min): ${a.title}\nWhy: ${a.why.summary}`,
      );
    }
  }

  if (weakest.length > 0) {
    const lines = weakest
      .map((m) => `- ${m.concept.name}: ${Math.round(m.score)}/100`)
      .join("\n");
    sections.push(`Weakest concepts right now:\n${lines}`);
  }

  if (memories.length > 0) {
    const lines = memories.map((m) => `- [${m.type}] ${m.content}`).join("\n");
    sections.push(`Recent notes about this student:\n${lines}`);
  }

  if (sections.length === 0) return "";

  return sections.join("\n\n");
}
