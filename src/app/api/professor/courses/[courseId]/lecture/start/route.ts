/**
 * Phase 14 — POST /lecture/start.
 *
 * Creates a fresh `LectureSession` for the course, returning its id +
 * startedAt. The frontend opens the live screen + subscribes to the
 * SSE stream using the returned id.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  forbidden,
  notFound,
} from "@/lib/api-utils";
import { startLectureSession } from "@/lib/services/lecture/orchestrator";
import { StartLectureRequestSchema } from "@/lib/types/lecture";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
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
    return forbidden("Only the course's professor can start a lecture");
  }

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    // empty body is allowed — zoomMeetingId is optional
  }
  const parsed = StartLectureRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(`Invalid request: ${parsed.error.message.slice(0, 200)}`);
  }

  const lecture = await startLectureSession({
    courseId,
    professorId: userId,
    zoomMeetingId: parsed.data.zoomMeetingId ?? null,
  });

  return NextResponse.json({
    sessionId: lecture.id,
    startedAt: lecture.startedAt.toISOString(),
  });
}
