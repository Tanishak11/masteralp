import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getAbandonedSession } from "@/lib/services/abandoned-session";

/**
 * GET /api/student/abandoned-session — Phase 24 (Pillar 10) P-resume/1.
 *
 * Powers the "Pick up where you left off" card on /today. Returns
 * { hasAbandoned: false } when no session matches the abandon-window
 * criteria, or when the student is paused.
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const session = await getAbandonedSession(userId);
  return NextResponse.json(session);
}
