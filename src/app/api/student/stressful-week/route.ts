import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getStressfulWeekStatus } from "@/lib/services/stressful-week";

/**
 * GET /api/student/stressful-week — Phase 24 (Pillar 10) P-stress/1.
 *
 * Powers the calm "Heavy week ahead" card on /today. Returns
 * { hasStress: false } when fewer than 3 graded deadlines fall in
 * the next 3 days, or when the student is paused via /coach > settings.
 *
 * Optional `?courseId=…` narrows the deadline scan to one enrolled
 * course — used by the course-scoped Today tab so a BUS 290 deadline
 * doesn't show on a BUS 284 page.
 */
export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  const status = await getStressfulWeekStatus(userId, courseId);
  return NextResponse.json({ status });
}
