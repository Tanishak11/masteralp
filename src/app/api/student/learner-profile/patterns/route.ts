import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getStudentPatterns } from "@/lib/services/learner-profile";

/**
 * GET /api/student/learner-profile/patterns — Phase 22 (Pillar 4) P22/4.
 *
 * Powers the "Atlas has noticed…" card on /student/coach. Synthesizes
 * the student's aggregated signals into 2–3 narrative bullets via the
 * `coachPatternsAgent`. Returns `{ enoughData: false }` when the
 * input bundle is too thin or the agent call failed — the page
 * shows a calm cold-start cell instead of an error.
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const patterns = await getStudentPatterns(userId);
  return NextResponse.json({ patterns });
}
