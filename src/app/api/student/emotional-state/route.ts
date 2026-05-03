import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getEmotionalState } from "@/lib/services/emotional-state";

/**
 * GET /api/student/emotional-state — Phase 24 (Pillar 8) P-ei/1.
 *
 * Powers the calm interventions surface (currently a follow-on slice;
 * exposing the detector now so future surfaces can read it).
 *
 * Returns either `{ state: null }` (no signal) or the discouragement
 * status with sessionId + topic context for routing the intervention.
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const status = await getEmotionalState(userId);
  return NextResponse.json({ status });
}
