import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getActiveRunwaysForStudent } from "@/lib/services/exam-runway";

/**
 * GET /api/student/exam-runways — Phase 20 (Pillar 6) P20/1.
 *
 * Returns the student's currently-active ExamRunway rows — one per
 * upcoming exam in the next 14 days. Lazy-creates the row when an
 * exam newly enters the window. Powers the ExamRunwayCard on /today.
 *
 * Optional `?courseId=…` narrows to one enrolled course (used by the
 * course-scoped Today tab so a different course's exam doesn't render).
 *
 * Returns: { runways: ActiveRunway[] }
 */
export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  const runways = await getActiveRunwaysForStudent(userId, courseId);
  return NextResponse.json({ runways });
}
