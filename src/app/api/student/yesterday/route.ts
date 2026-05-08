import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * GET /api/student/yesterday — Phase 17 P17/1 + P17/4.
 *
 * The first beat of the new `/today` surface (Pillar 1). Returns the
 * student's most recent COMPLETED study session along with a tiny
 * recap derived from its SessionQuestion rows: total answered,
 * correct, accuracy, wall-clock minutes, and the topic.
 *
 * P17/4 adds a cross-course `streak` block — max active streak over
 * the student's per-course StudentStreak rows. State is `active` if
 * any row's lastActivityDate is today (UTC), `broken_today` if it's
 * only as recent as yesterday, otherwise current = 0.
 *
 * No LLM call — pure DB read.
 *
 * Returns:
 *   { hadSession: false, streak }
 *   {
 *     hadSession: true,
 *     sessionId, topicName,
 *     totalQuestions, correctCount, accuracyPct, durationMs,
 *     completedAt, courseId,
 *     streak: { current, state: 'active' | 'broken_today' }
 *   }
 */

type StreakBlock = {
  current: number;
  state: "active" | "broken_today";
};

export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  // Optional `?courseId=…` filter — used by the course-scoped Today
  // tab so the recap reads from the most recent session in that
  // specific course, not whichever course the student touched last.
  const { searchParams } = new URL(req.url);
  const courseFilter = searchParams.get("courseId");

  const [session, streak] = await Promise.all([
    db.studySession.findFirst({
      where: {
        studentId: userId,
        status: "COMPLETED",
        ...(courseFilter ? { courseId: courseFilter } : {}),
      },
      orderBy: { completedAt: "desc" },
      select: {
        id: true,
        topicName: true,
        courseId: true,
        startedAt: true,
        completedAt: true,
      },
    }),
    readCrossCourseStreak(userId),
  ]);

  if (!session) {
    return NextResponse.json({ hadSession: false, streak });
  }

  const answered = await db.sessionQuestion
    .findMany({
      where: { sessionId: session.id, isCorrect: { not: null } },
      select: { isCorrect: true, answeredAt: true },
    })
    .catch(() => []);

  const totalQuestions = answered.length;
  const correctCount = answered.reduce(
    (s, q) => s + (q.isCorrect ? 1 : 0),
    0,
  );
  const accuracyPct = totalQuestions > 0
    ? Math.round((correctCount / totalQuestions) * 100)
    : 0;

  const endRef = session.completedAt ?? new Date();
  const durationMs = Math.max(
    0,
    endRef.getTime() - session.startedAt.getTime(),
  );

  return NextResponse.json({
    hadSession: true,
    sessionId: session.id,
    topicName: session.topicName,
    courseId: session.courseId,
    totalQuestions,
    correctCount,
    accuracyPct,
    durationMs,
    completedAt: session.completedAt?.toISOString() ?? null,
    streak,
  });
}

async function readCrossCourseStreak(userId: string): Promise<StreakBlock> {
  const rows = await db.studentStreak
    .findMany({
      where: { studentId: userId },
      select: { currentStreak: true, lastActivityDate: true },
    })
    .catch(() => []);

  const today = startOfUtcDay(new Date());
  const yesterday = today - 86_400_000;

  let best = 0;
  let active = false;
  let recent = false;
  for (const row of rows) {
    if (!row.lastActivityDate || row.currentStreak <= 0) continue;
    const day = startOfUtcDay(row.lastActivityDate);
    if (day === today) {
      active = true;
      if (row.currentStreak > best) best = row.currentStreak;
    } else if (day === yesterday) {
      recent = true;
      if (row.currentStreak > best) best = row.currentStreak;
    }
  }

  if (!active && !recent) {
    return { current: 0, state: "active" };
  }
  return {
    current: best,
    state: active ? "active" : "broken_today",
  };
}

function startOfUtcDay(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
