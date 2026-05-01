/**
 * Phase 14 — Server-Sent Events stream for the professor's live screen.
 *
 * Subscribes to the orchestrator's per-session pub/sub. Streams JSON
 * events as `data: ...\n\n`. On disconnect, the subscription is
 * dropped (no leaks). Heartbeat every 25s to keep proxies alive.
 */

import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, forbidden, notFound } from "@/lib/api-utils";
import { subscribeProf } from "@/lib/services/lecture/orchestrator";
import type { LectureSseEvent } from "@/lib/types/lecture";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: Request,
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
    return forbidden("Only the session's professor can stream");
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: LectureSseEvent) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
        } catch {
          // controller may already be closed
        }
      };
      const unsubscribe = subscribeProf(sessionId, send);
      send({ type: "session_started", sessionId });

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: heartbeat\n\n`));
        } catch {
          /* closed */
        }
      }, 25_000);

      const onAbort = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener("abort", onAbort);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
