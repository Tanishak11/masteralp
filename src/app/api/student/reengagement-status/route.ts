import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getReengagementStatus } from "@/lib/services/reengagement";

/**
 * GET /api/student/reengagement-status — Phase 24 (Pillar 10) P-reengage/1.
 *
 * Powers the calm welcome-back banner that lands at the top of /today
 * when the student's been away ≥2 days. See `getReengagementStatus`
 * for tier semantics.
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const status = await getReengagementStatus(userId);
  return NextResponse.json({ status });
}
