import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { coachRecapAgent } from "@/lib/agents/definitions/council/coach-recap";

/**
 * GET /api/student/yesterday-recap — Phase 17 P17/5.
 *
 * Coach-written headline for the YESTERDAY card on /today. Pulls the
 * student's most recent COMPLETED session, builds a per-question +
 * teach-back signal pack, and runs the `coach-recap` council agent.
 *
 * On any failure (no session, agent error, schema validation) returns
 * `{ hasRecap: false }` so the client falls back to the heuristic
 * headline already shipped in P17/1.
 *
 * Returns:
 *   { hasRecap: false }
 *   { hasRecap: true, recap: string, sessionId, completedAt }
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const session = await db.studySession.findFirst({
    where: { studentId: userId, status: "COMPLETED" },
    orderBy: { completedAt: "desc" },
    select: {
      id: true,
      topicName: true,
      courseId: true,
      startedAt: true,
      completedAt: true,
    },
  });

  if (!session) {
    return NextResponse.json({ hasRecap: false });
  }

  const [answered, reflection] = await Promise.all([
    db.sessionQuestion
      .findMany({
        where: { sessionId: session.id, isCorrect: { not: null } },
        orderBy: { sortOrder: "asc" },
        select: { isCorrect: true, sourceTopicName: true },
      })
      .catch(() => []),
    db.reflectionScore
      .findUnique({
        where: { sessionId: session.id },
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

  const endRef = session.completedAt ?? new Date();
  const durationMinutes = Math.max(
    1,
    Math.round((endRef.getTime() - session.startedAt.getTime()) / 60_000),
  );

  try {
    const result = await councilCall({
      agent: coachRecapAgent,
      ctx: { studentId: userId, courseId: session.courseId },
      input: {
        topicName: session.topicName,
        durationMinutes,
        totalQuestions,
        correctCount,
        accuracyPct,
        wrongTopics,
        teachBackText: reflection?.teachBackText
          ? reflection.teachBackText.slice(0, 600)
          : null,
      },
    });

    return NextResponse.json({
      hasRecap: true,
      recap: result.output.recap,
      sessionId: session.id,
      completedAt: session.completedAt?.toISOString() ?? null,
    });
  } catch (err) {
    logger.warn("/yesterday-recap: coach agent failed; falling back", {
      sessionId: session.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ hasRecap: false });
  }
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
