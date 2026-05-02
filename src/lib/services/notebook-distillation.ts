import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { coachDistillAgent } from "@/lib/agents/definitions/council/coach-distill";

/**
 * Notebook distillation service — Phase 19 P19/2.
 *
 * Called fire-and-forget when a study session transitions to
 * COMPLETED. Reads the session's signals, runs the `coach-distill`
 * council agent, and writes a single NotebookEntry attributed to
 * the session.
 *
 * Idempotent: if a NotebookEntry with `source.kind === "session"`
 * and `source.refId === sessionId` already exists for this student,
 * it skips. Safe to retry.
 *
 * Returns the created entry id, or null if anything was skipped or
 * failed (callers don't surface errors).
 */
export async function distillSessionToNotebook(
  sessionId: string,
): Promise<string | null> {
  const session = await db.studySession
    .findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        studentId: true,
        courseId: true,
        topicName: true,
        status: true,
      },
    })
    .catch(() => null);
  if (!session || session.status !== "COMPLETED") return null;

  // Idempotency check — has a session entry for this sessionId already
  // landed for this student? Use a Postgres JSON path on `source.refId`.
  const existing = await db.notebookEntry
    .findFirst({
      where: {
        studentId: session.studentId,
        courseId: session.courseId,
        deletedAt: null,
        source: { path: ["refId"], equals: sessionId },
      },
      select: { id: true },
    })
    .catch(() => null);
  if (existing) return null;

  // Find the lesson week to populate weekIndex. Best-effort: the
  // session's conceptId may not map cleanly to a lesson, so we fall
  // back to the latest week in the course's syllabus when no link is
  // found, then to 0 if there is no syllabus at all.
  const week = await resolveWeekIndex(session.courseId).catch(() => 0);

  const [answered, reflection] = await Promise.all([
    db.sessionQuestion
      .findMany({
        where: { sessionId, isCorrect: { not: null } },
        orderBy: { sortOrder: "asc" },
        select: { isCorrect: true, sourceTopicName: true },
      })
      .catch(() => []),
    db.reflectionScore
      .findUnique({
        where: { sessionId },
        select: { teachBackText: true },
      })
      .catch(() => null),
  ]);

  const totalQuestions = answered.length;
  const correctCount = answered.reduce(
    (s, q) => s + (q.isCorrect ? 1 : 0),
    0,
  );
  const accuracyPct = totalQuestions > 0
    ? Math.round((correctCount / totalQuestions) * 100)
    : 0;
  const wrongTopics = uniqueTopics(
    answered.filter((q) => !q.isCorrect).map((q) => q.sourceTopicName),
  );

  let notebookLine: string;
  try {
    const result = await councilCall({
      agent: coachDistillAgent,
      ctx: { studentId: session.studentId, courseId: session.courseId },
      input: {
        topicName: session.topicName,
        totalQuestions,
        correctCount,
        accuracyPct,
        wrongTopics,
        teachBackText: reflection?.teachBackText
          ? reflection.teachBackText.slice(0, 600)
          : null,
      },
    });
    notebookLine = result.output.notebookLine;
  } catch (err) {
    logger.warn("notebook-distillation: coach-distill failed; skipping", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  try {
    const entry = await db.notebookEntry.create({
      data: {
        studentId: session.studentId,
        courseId: session.courseId,
        weekIndex: week,
        lineMarkdown: notebookLine,
        source: { kind: "session", refId: sessionId },
        authoredBy: "ATLAS",
      },
      select: { id: true },
    });
    return entry.id;
  } catch (err) {
    logger.warn("notebook-distillation: NotebookEntry write failed", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

async function resolveWeekIndex(courseId: string): Promise<number> {
  const syllabus = await db.syllabus.findUnique({
    where: { courseId },
    select: {
      weeks: {
        orderBy: { weekNumber: "desc" },
        take: 1,
        select: { weekNumber: true },
      },
    },
  });
  return syllabus?.weeks[0]?.weekNumber ?? 0;
}

function uniqueTopics(topics: (string | null)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of topics) {
    if (!t) continue;
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= 3) break;
  }
  return out;
}
