import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, tooManyRequests } from "@/lib/api-utils";
import { rateLimit } from "@/lib/rate-limit";

export async function GET() {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const rl = rateLimit(`export:${userId}`, 3, 60_000 * 60);
  if (!rl.success) return tooManyRequests();

  const [user, enrollments, attempts, mastery, streaks, studyPlans] =
    await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          onboardedAt: true,
        },
      }),
      db.enrollment.findMany({
        where: { studentId: userId },
        include: {
          course: {
            select: { id: true, title: true, code: true, term: true },
          },
        },
      }),
      db.assessmentAttempt.findMany({
        where: { studentId: userId },
        select: {
          id: true,
          assessmentId: true,
          status: true,
          totalScore: true,
          maxPossible: true,
          percentage: true,
          startedAt: true,
          submittedAt: true,
          duration: true,
        },
        orderBy: { startedAt: "desc" },
      }),
      db.conceptMastery.findMany({
        where: { studentId: userId },
        include: {
          concept: { select: { name: true } },
        },
      }),
      db.studentStreak.findMany({
        where: { studentId: userId },
        select: {
          currentStreak: true,
          longestStreak: true,
          lastActivityDate: true,
        },
      }),
      db.studyPlan.findMany({
        where: { studentId: userId },
        select: {
          id: true,
          status: true,
          generatedAt: true,
          updatedAt: true,
          missions: {
            select: {
              title: true,
              type: true,
              status: true,
              items: {
                select: { title: true, isCompleted: true },
              },
            },
          },
        },
        orderBy: { generatedAt: "desc" },
      }),
    ]);

  const assessmentIds = [...new Set(attempts.map((a) => a.assessmentId))];
  const assessments = await db.assessment.findMany({
    where: { id: { in: assessmentIds } },
    select: { id: true, title: true, type: true },
  });
  const assessmentMap = new Map(assessments.map((a) => [a.id, a]));

  const exportData = {
    exportedAt: new Date().toISOString(),
    profile: user,
    enrollments: enrollments.map((e) => ({
      course: e.course,
      enrolledAt: e.enrolledAt,
    })),
    assessmentAttempts: attempts.map((a) => {
      const assessment = assessmentMap.get(a.assessmentId);
      return {
        assessment: assessment?.title ?? a.assessmentId,
        type: assessment?.type ?? "UNKNOWN",
        status: a.status,
        score: a.totalScore,
        maxPossible: a.maxPossible,
        percentage: a.percentage,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        duration: a.duration,
      };
    }),
    mastery: mastery.map((m) => ({
      concept: m.concept.name,
      level: m.level,
      score: m.score,
      hasMisconceptions: m.hasMisconceptions,
    })),
    streaks,
    studyPlans: studyPlans.map((sp) => ({
      status: sp.status,
      generatedAt: sp.generatedAt,
      updatedAt: sp.updatedAt,
      missions: sp.missions.map((m) => ({
        title: m.title,
        type: m.type,
        status: m.status,
        items: m.items,
      })),
    })),
  };

  return new NextResponse(JSON.stringify(exportData, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="masteralp-data-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
