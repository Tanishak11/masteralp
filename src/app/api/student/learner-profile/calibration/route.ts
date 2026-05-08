import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getStudentCalibration } from "@/lib/services/learner-profile";

/**
 * GET /api/student/learner-profile/calibration — Phase 22 (Pillar 4) P22/2.
 *
 * Powers the Calibration card on /student/coach. Returns either a
 * cold-start `{ enoughData: false }` payload or per-confidence-bucket
 * accuracy + a sample-weighted verdict ("slightly overconfident" etc.).
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const calibration = await getStudentCalibration(userId);
  return NextResponse.json({ calibration });
}
