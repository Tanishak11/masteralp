import { db } from "@/lib/db";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { APPROVED_ONLY } from "@/lib/enrollment-filters";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  // Filter to APPROVED — pending/denied enrollments must NOT show up on
  // the leaderboard (and would have no scored attempts anyway).
  const enrollments = await db.enrollment.findMany({
    where: { courseId, ...APPROVED_ONLY },
    select: {
      studentId: true,
      student: { select: { id: true, name: true } },
    },
  });

  const studentIds = enrollments.map((e) => e.studentId);

  const attempts = await db.assessmentAttempt.findMany({
    where: {
      studentId: { in: studentIds },
      assessment: { courseId },
      status: "GRADED",
      percentage: { not: null },
    },
    select: {
      studentId: true,
      percentage: true,
    },
  });

  const streaks = await db.studentStreak.findMany({
    where: { courseId, studentId: { in: studentIds } },
    select: { studentId: true, currentStreak: true },
  });

  const streakMap = new Map(streaks.map((s) => [s.studentId, s.currentStreak]));

  const scoreMap = new Map<string, { total: number; count: number }>();
  for (const a of attempts) {
    const entry = scoreMap.get(a.studentId) ?? { total: 0, count: 0 };
    entry.total += a.percentage ?? 0;
    entry.count += 1;
    scoreMap.set(a.studentId, entry);
  }

  const leaderboard = enrollments
    .map((e) => {
      const scores = scoreMap.get(e.studentId);
      const avg = scores && scores.count > 0 ? Math.round(scores.total / scores.count) : null;
      return {
        studentId: e.studentId,
        name: e.student.name,
        avgScore: avg,
        assessmentsTaken: scores?.count ?? 0,
        streak: streakMap.get(e.studentId) ?? 0,
      };
    })
    .sort((a, b) => (b.avgScore ?? 0) - (a.avgScore ?? 0));

  const currentUserId = userId;
  const anonymized = leaderboard.map((entry, index) => ({
    rank: index + 1,
    name: entry.studentId === currentUserId ? entry.name : `Student ${index + 1}`,
    avgScore: entry.avgScore,
    assessmentsTaken: entry.assessmentsTaken,
    streak: entry.streak,
    isCurrentUser: entry.studentId === currentUserId,
  }));

  return NextResponse.json({ leaderboard: anonymized });
}
