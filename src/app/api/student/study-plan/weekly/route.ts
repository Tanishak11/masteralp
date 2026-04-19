import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { getWeeklyStudyView } from "@/lib/services/syllabus-weekly-study-plan";

// ───────────────────────────────────────────────────────────────────────────
//  GET /api/student/study-plan/weekly?course=<courseId>
//
//  Returns the syllabus-weekly partition for the caller's study plan in the
//  given course. The caller is expected to ALSO call /api/student/study-plan
//  /smart for the full SmartStudyView; the partition here just classifies
//  mission ids into on-deck / catching-up / looking-ahead / other buckets.
//
//  Returns weeklyActive=false when the syllabus isn't in an active state —
//  caller renders the classic layout.
// ───────────────────────────────────────────────────────────────────────────

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const url = new URL(req.url);
  const courseId = url.searchParams.get("course");
  if (!courseId) return apiError("Missing ?course= parameter", 400);

  // Enrollment check (students are the expected caller). Professors previewing
  // the weekly mastery path would need a separate preview route; out of scope.
  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: userId },
    select: { id: true },
  });
  if (!enrollment) return apiError("Course not found", 404);

  const view = await getWeeklyStudyView(userId, courseId);
  return NextResponse.json(view);
}
