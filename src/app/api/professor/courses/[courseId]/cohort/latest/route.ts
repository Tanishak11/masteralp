/**
 * Phase 13 — GET the most recent CohortSnapshot for a course.
 *
 * Used by the Class Brain dashboard's server component on first load.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  forbidden,
  notFound,
} from "@/lib/api-utils";
import type { CohortSnapshotPayload } from "@/lib/types/cohort";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const role = session.user.role;

  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) return notFound("Course not found");
  if (course.professorId !== userId && role !== "MASTERALP_STAFF") {
    return forbidden("Only the course's professor can view the Class Brain");
  }

  const latest = await db.cohortSnapshot.findFirst({
    where: { courseId },
    orderBy: { capturedAt: "desc" },
    select: {
      id: true,
      capturedAt: true,
      generatorVersion: true,
      studentN: true,
      latencyMs: true,
      payload: true,
    },
  });

  if (!latest) {
    return NextResponse.json({ snapshot: null });
  }

  return NextResponse.json({
    snapshot: {
      id: latest.id,
      capturedAt: latest.capturedAt.toISOString(),
      generatorVersion: latest.generatorVersion,
      studentN: latest.studentN,
      latencyMs: latest.latencyMs,
      payload: latest.payload as unknown as CohortSnapshotPayload,
    },
  });
}
