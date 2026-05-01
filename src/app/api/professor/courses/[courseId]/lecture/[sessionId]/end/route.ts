import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  forbidden,
  notFound,
} from "@/lib/api-utils";
import { endLectureSession } from "@/lib/services/lecture/orchestrator";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; sessionId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const role = session.user.role;

  const { courseId, sessionId } = await params;

  const lecture = await db.lectureSession.findUnique({
    where: { id: sessionId },
    select: { id: true, courseId: true, professorId: true, endedAt: true },
  });
  if (!lecture || lecture.courseId !== courseId) {
    return notFound("Lecture session not found");
  }
  if (lecture.professorId !== userId && role !== "MASTERALP_STAFF") {
    return forbidden("Only the session's professor can end it");
  }
  if (lecture.endedAt) {
    return NextResponse.json({ ok: true, alreadyEnded: true });
  }

  const result = await endLectureSession({ sessionId, professorId: userId });
  return NextResponse.json({
    sessionId: result.session.id,
    endedAt: result.session.endedAt?.toISOString() ?? null,
    lessonsQueued: result.lessonsQueued,
  });
}
