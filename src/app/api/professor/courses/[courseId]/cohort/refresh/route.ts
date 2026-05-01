/**
 * Phase 13 — manual "Refresh now" button on the Class Brain dashboard.
 *
 * Rate-limited to 1 manual refresh per course per hour. Daily cron
 * still writes its own snapshot regardless.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  forbidden,
  notFound,
  tooManyRequests,
} from "@/lib/api-utils";
import { regenerateCohortSnapshot } from "@/lib/services/cohort-intelligence";

export const dynamic = "force-dynamic";

const MANUAL_RATE_LIMIT_MS = 60 * 60 * 1000;

export async function POST(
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
    return forbidden("Only the course's professor can refresh the Class Brain");
  }

  // Throttle manual refreshes — at most one per hour per course.
  const recentManual = await db.learningEvent.findFirst({
    where: {
      type: "COHORT_SNAPSHOT_GENERATED",
      courseId,
      createdAt: { gte: new Date(Date.now() - MANUAL_RATE_LIMIT_MS) },
      payload: { path: ["triggeredBy"], equals: "manual" },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (recentManual) {
    const minutesAgo = Math.floor(
      (Date.now() - recentManual.createdAt.getTime()) / 60_000,
    );
    return tooManyRequests();
  }

  try {
    const snapshot = await regenerateCohortSnapshot({
      courseId,
      triggeredBy: "manual",
      triggeredByUserId: userId,
    });
    return NextResponse.json({
      snapshotId: snapshot.id,
      capturedAt: snapshot.capturedAt.toISOString(),
      studentN: snapshot.studentN,
      latencyMs: snapshot.latencyMs,
    });
  } catch (err) {
    return apiError(
      `Refresh failed: ${err instanceof Error ? err.message : String(err)}`,
      500,
    );
  }
}
