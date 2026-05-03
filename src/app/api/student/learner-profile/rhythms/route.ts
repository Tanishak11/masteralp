import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getStudentRhythms } from "@/lib/services/learner-profile";

/**
 * GET /api/student/learner-profile/rhythms — Phase 22 (Pillar 4) P22/1.
 *
 * Powers the "Your rhythms" card on /student/coach. Returns either a
 * cold-start `{ enoughData: false }` payload or the aggregated
 * best-day / best-time / mean-session signals.
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const rhythms = await getStudentRhythms(userId);
  return NextResponse.json({ rhythms });
}
