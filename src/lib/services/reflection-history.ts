import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * Reflection history — Phase 24 (Pillar 8) memory surface.
 *
 * Plan §4.8 — when the student is about to write a teach-back on a
 * concept they've reflected on before, surface a "you've done this
 * before" memory chip. The growth signal is more emotionally
 * resonant than a raw score and is invisible to professors (it's a
 * private affordance).
 *
 * Match strategy: prefer conceptId (precise) over topicName (lossy
 * but works when concept tagging is absent). Excludes the current
 * session so a re-submission of the same teach-back doesn't echo.
 */

export type PriorReflection = {
  /** Truncated to 180 chars for the chip — full text isn't surfaced. */
  teachBackPreview: string;
  /** Average of mechanism + transfer + terminology, in [0, 1]. */
  overallScore: number;
  completedAt: string;
  daysAgo: number;
  /** "concept" if matched on conceptId, "topic" if fell back to topicName. */
  matchedOn: "concept" | "topic";
};

const PREVIEW_CHARS = 180;

export async function getPriorReflectionForSession(args: {
  studentId: string;
  sessionId: string;
}): Promise<PriorReflection | null> {
  try {
    const current = await db.studySession.findUnique({
      where: { id: args.sessionId },
      select: { studentId: true, conceptId: true, topicName: true },
    });
    if (!current || current.studentId !== args.studentId) return null;

    // ReflectionScore has no Prisma relation back to StudySession (FK
    // exists in the DB but the model omits it), so we narrow by sessionId
    // in two steps: (1) collect peer sessions with matching concept/topic,
    // (2) find the most recent ReflectionScore among them.
    const peerSessions = await db.studySession.findMany({
      where: {
        studentId: args.studentId,
        id: { not: args.sessionId },
        ...(current.conceptId
          ? { conceptId: current.conceptId }
          : { topicName: current.topicName }),
      },
      select: { id: true },
    });
    if (peerSessions.length === 0) return null;

    const prior = await db.reflectionScore.findFirst({
      where: {
        studentId: args.studentId,
        sessionId: { in: peerSessions.map((s) => s.id) },
      },
      orderBy: { createdAt: "desc" },
      select: {
        teachBackText: true,
        mechanismScore: true,
        transferScore: true,
        terminologyScore: true,
        createdAt: true,
      },
    });
    if (!prior) return null;

    const overallScore =
      (prior.mechanismScore + prior.transferScore + prior.terminologyScore) / 3;
    const daysAgo = Math.max(
      0,
      Math.floor((Date.now() - prior.createdAt.getTime()) / 86_400_000),
    );

    const text = prior.teachBackText.trim();
    const teachBackPreview =
      text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS - 1)}…` : text;

    return {
      teachBackPreview,
      overallScore,
      completedAt: prior.createdAt.toISOString(),
      daysAgo,
      matchedOn: current.conceptId ? "concept" : "topic",
    };
  } catch (err) {
    logger.warn("reflection-history: lookup failed", {
      sessionId: args.sessionId,
      studentId: args.studentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
