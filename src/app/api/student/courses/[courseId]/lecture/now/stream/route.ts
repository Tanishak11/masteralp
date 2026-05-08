/**
 * Phase 14 — student SSE stream for the live lecture pulse modal.
 *
 * Looks up the active LectureSession for the course; if there is one,
 * subscribes the student to its student-bus. When the prof fires a
 * pulse the student receives a `pulse_prompt` event and answers via
 * `/lecture/now/pulse/answer`. On session_ended the stream emits and
 * closes.
 */

import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, forbidden, notFound } from "@/lib/api-utils";
import {
  getActiveSessionForCourse,
  subscribeStudents,
} from "@/lib/services/lecture/orchestrator";
import type { StudentLectureSseEvent } from "@/lib/types/lecture";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  // Verify the student is enrolled in this course.
  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: userId, status: "APPROVED" },
    select: { id: true },
  });
  if (!enrollment) return forbidden("Not enrolled in this course");

  const session = await getActiveSessionForCourse(courseId);
  if (!session) return notFound("No active lecture for this course");

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: StudentLectureSseEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          /* controller closed */
        }
      };
      const unsubscribe = subscribeStudents(session.id, send);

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
