import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getRunwayDetail } from "@/lib/services/exam-runway";

/**
 * GET /api/student/exam-runways/[examKeyDateId] — Phase 20 (Pillar 6) P20/2.
 *
 * Returns the per-(student, exam) detail payload that powers
 * /student/exam/[examKeyDateId]. Verifies enrollment, lazy-creates
 * the runway row when needed, and returns the common substrate
 * (concept list + mock paper status) that the four phase bodies
 * share. Past exams degrade with 410 Gone so a stale link explains
 * itself instead of 404-ing silently.
 *
 * Status codes:
 *   200  { ok: true, detail }
 *   403  { ok: false, reason: "not_enrolled" }
 *   404  { ok: false, reason: "not_found" }
 *   410  { ok: false, reason: "expired" }
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ examKeyDateId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { examKeyDateId } = await params;
  const result = await getRunwayDetail(userId, examKeyDateId);

  if (!result.ok) {
    const status =
      result.reason === "not_enrolled"
        ? 403
        : result.reason === "expired"
          ? 410
          : 404;
    return NextResponse.json(
      { ok: false, reason: result.reason },
      { status },
    );
  }

  return NextResponse.json({ ok: true, detail: result.detail });
}
