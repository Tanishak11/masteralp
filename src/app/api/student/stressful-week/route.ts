import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getStressfulWeekStatus } from "@/lib/services/stressful-week";

/**
 * GET /api/student/stressful-week — Phase 24 (Pillar 10) P-stress/1.
 *
 * Powers the calm "Heavy week ahead" card on /today. Returns
 * { hasStress: false } when fewer than 3 graded deadlines fall in
 * the next 3 days, or when the student is paused via /coach > settings.
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const status = await getStressfulWeekStatus(userId);
  return NextResponse.json({ status });
}
