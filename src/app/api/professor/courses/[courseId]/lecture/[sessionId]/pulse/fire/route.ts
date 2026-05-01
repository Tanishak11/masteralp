import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  forbidden,
  notFound,
} from "@/lib/api-utils";
import { firePulsePrompt } from "@/lib/services/lecture/orchestrator";

export const dynamic = "force-dynamic";

/**
 * Phase 14 — POST /lecture/[sessionId]/pulse/fire.
 *
 * Professor clicks "Pulse" button → all student SSE subscribers
 * receive a `pulse_prompt` event and answer via `/student/.../pulse/answer`.
 */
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
  if (!lecture || lecture.courseId !== courseId) return notFound("Lecture not found");
  if (lecture.professorId !== userId && role !== "MASTERALP_STAFF") {
    return forbidden("Only the session's professor can fire pulses");
  }
  if (lecture.endedAt) {
    return NextResponse.json({ error: "session ended" }, { status: 400 });
  }

  await firePulsePrompt({ sessionId });
  return NextResponse.json({ ok: true });
}
