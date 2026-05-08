import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getAbandonedSession } from "@/lib/services/abandoned-session";

/**
 * GET /api/student/abandoned-session — Phase 24 (Pillar 10) P-resume/1.
 *
 * Powers the "Pick up where you left off" card on /today. Returns
 * { hasAbandoned: false } when no session matches the abandon-window
 * criteria, or when the student is paused.
 *
 * Optional `?courseId=` scopes the lookup to a single course so the
 * course-specific Today page never surfaces another course's session
 * (audit 2026-05, P0-6).
 */
export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId") ?? undefined;

  const session = await getAbandonedSession(userId, courseId);
  return NextResponse.json(session);
}
