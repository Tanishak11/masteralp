/**
 * Phase 19 — POST /api/student/peer/sessions/[sessionId]/end
 *
 * Either participant can end an ACTIVE session. Marks status =
 * ENDED_OK, publishes `ended` to the channel, kicks the teach-back
 * grader (which then publishes `graded`).
 *
 * Auth: caller must be a participant.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { publish } from "@/lib/services/peer/orchestrator";
import { gradeAndPersist } from "@/lib/services/peer/teach-back-grader";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { sessionId } = await params;
  const dbSession = await db.peerSession.findUnique({
    where: { id: sessionId },
    select: { id: true, status: true, participantIds: true, conceptId: true, courseId: true },
  });
  if (!dbSession) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!dbSession.participantIds.includes(session.user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (dbSession.status !== "ACTIVE") {
    return NextResponse.json(
      { error: `Session is ${dbSession.status}` },
      { status: 409 },
    );
  }

  await db.peerSession.update({
    where: { id: sessionId },
    data: { status: "ENDED_OK", endedAt: new Date() },
  });
  publish(sessionId, { type: "ended", sessionId, status: "ENDED_OK" });

  try {
    await db.learningEvent.create({
      data: {
        type: "PEER_SESSION_ENDED",
        userId: session.user.id,
        courseId: dbSession.courseId ?? undefined,
        conceptId: dbSession.conceptId ?? undefined,
        payload: { sessionId, endedBy: session.user.id },
      },
    });
  } catch (err) {
    logger.warn("PEER_SESSION_ENDED event failed", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Kick grading async; the SSE channel will get a `graded` event.
  void gradeAndPersist({ sessionId }).catch((err) => {
    logger.warn("teach-back grading failed", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  return NextResponse.json({ ok: true });
}
