import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { getStudentCohortComparison } from "@/lib/services/learner-profile";

/**
 * GET /api/student/learner-profile/cohort-comparison?courseId=...
 *
 * Phase 24 (Pillar 4) — opt-in cohort comparison surface. Returns
 * `{ comparison: CohortComparison | null, courseId?: string }`.
 * Service returns null when the student hasn't opted in (the common
 * case until they flip the toggle on /coach), or when the cohort
 * doesn't have enough peers to ground a percentile.
 *
 * When `courseId` is omitted, falls back to the student's most
 * recently active course (latest StudySession), so the consumer
 * surface on /coach (which is course-agnostic) doesn't have to pick.
 */
export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  let courseId = new URL(req.url).searchParams.get("courseId");
  if (!courseId) {
    const lastSession = await db.studySession.findFirst({
      where: { studentId: userId },
      orderBy: { startedAt: "desc" },
      select: { courseId: true },
    });
    courseId = lastSession?.courseId ?? null;
  }
  if (!courseId) {
    return NextResponse.json({ comparison: null });
  }

  const comparison = await getStudentCohortComparison({
    studentId: userId,
    courseId,
  });
  return NextResponse.json({ comparison, courseId });
}
