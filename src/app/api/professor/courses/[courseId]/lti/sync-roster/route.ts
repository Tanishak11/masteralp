/**
 * Phase 17 — Manual NRPS roster sync trigger.
 *
 * V1: validates auth + course-LTI linkage, then calls
 * `reconcileNrpsRoster` with an empty `members[]` (since fetching the
 * platform's NRPS endpoint requires a real LMS access token we don't
 * have in dev). The endpoint exists today so /ops can wire it up; the
 * actual NRPS HTTP fetch lands once a pilot LMS provides credentials.
 *
 * The deterministic core of `reconcileNrpsRoster` is exercised by
 * `scripts/eval/marketplace-smoke.ts` and a future
 * `scripts/eval/lti-roster-smoke.ts`.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { reconcileNrpsRoster } from "@/lib/integrations/lti/roster";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      professorId: true,
      ltiPlatformId: true,
      ltiContextId: true,
      universityId: true,
    },
  });
  if (!course) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!course.ltiPlatformId || !course.ltiContextId) {
    return NextResponse.json(
      { error: "Course is not LTI-linked" },
      { status: 400 },
    );
  }

  // V1 stub: pass empty members[] so the reconcile path runs and
  // emits its LTI_ROSTER_SYNCED event with `removed: 0, added: 0`.
  // Real NRPS fetch is wired in 17b once a pilot LMS provides
  // OAuth2 client credentials we can store + use.
  const summary = await reconcileNrpsRoster({
    courseId: course.id,
    ltiPlatformId: course.ltiPlatformId,
    universityId: course.universityId,
    members: [],
  });

  return NextResponse.json({
    summary,
    note: "V1 stub: pass empty members[] — NRPS fetch lands in 17b.",
  });
}
