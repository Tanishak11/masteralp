import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import { getDirectorState } from "@/lib/agents/director/state";

/**
 * GET /api/mastery-path/director/stream?courseId=...
 *
 * SSE endpoint that pushes Director state changes to the client. Phase 1
 * implementation: poll the DirectorState row every 4 seconds and emit a
 * `state_patch` event whenever `version` or `updatedAt` advances. The
 * client refetches /api/mastery-path/plan on each patch.
 *
 * Phase 3 will replace polling with a Postgres LISTEN/NOTIFY hook fired
 * inside directorTick, so updates land in milliseconds. The client
 * contract here doesn't change.
 *
 * SSE frame format matches the existing tutor SSE pattern:
 *   event: <kind>
 *   data: <JSON>
 *   \n
 *
 * Events emitted:
 *   - hello       — sent immediately with current { version, generatedAt }
 *   - state_patch — sent on every detected version bump
 *   - heartbeat   — every 20s to keep the connection alive
 *   - done        — on graceful close (rarely; client usually closes first)
 *   - error       — terminal error
 */

const querySchema = z.object({
  courseId: z.string().min(1),
});

const POLL_MS = 4_000;
const HEARTBEAT_MS = 20_000;
const MAX_DURATION_MS = 5 * 60 * 1000; // 5 min soft cap; client reconnects.

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    courseId: url.searchParams.get("courseId") ?? undefined,
  });
  if (!parsed.success) return apiError("courseId is required");

  const studentId = auth.userId;
  const { courseId } = parsed.data;

  // Enrollment check — same defense-in-depth as every other mastery-path
  // route. Prevents subscribing to another student's stream.
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId } },
    select: { courseId: true },
  });
  if (!enrollment) return apiError("Not enrolled in this course", 404);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          // Stream already closed by the client; mark closed.
          closed = true;
        }
      };

      // Send the initial state.
      let lastVersion = -1;
      let lastUpdatedAt = 0;
      try {
        const initial = await getDirectorState(studentId, courseId);
        if (initial) {
          lastVersion = initial.version;
          lastUpdatedAt = initial.generatedAt.getTime();
        }
        send("hello", {
          version: lastVersion,
          generatedAt: initial?.generatedAt.toISOString() ?? null,
        });
      } catch (err) {
        logger.warn("director-stream: initial read failed", {
          studentId,
          courseId,
          error: err instanceof Error ? err.message : String(err),
        });
        send("hello", { version: -1, generatedAt: null });
      }

      const start = Date.now();
      let lastHeartbeat = start;

      // Polling loop. Phase 3 will replace with LISTEN/NOTIFY.
      const tick = async () => {
        if (closed) return;
        const now = Date.now();

        if (now - start > MAX_DURATION_MS) {
          send("done", { reason: "max-duration" });
          try {
            controller.close();
          } catch {
            /* ignore */
          }
          closed = true;
          return;
        }

        try {
          const current = await getDirectorState(studentId, courseId);
          if (current) {
            const updatedAtMs = current.generatedAt.getTime();
            if (
              current.version !== lastVersion ||
              updatedAtMs !== lastUpdatedAt
            ) {
              lastVersion = current.version;
              lastUpdatedAt = updatedAtMs;
              send("state_patch", {
                version: current.version,
                generatedAt: current.generatedAt.toISOString(),
              });
            }
          }
        } catch (err) {
          // Transient DB hiccup — keep the stream alive, just log.
          logger.warn("director-stream: poll failed", {
            studentId,
            courseId,
            error: err instanceof Error ? err.message : String(err),
          });
        }

        if (now - lastHeartbeat > HEARTBEAT_MS) {
          lastHeartbeat = now;
          send("heartbeat", { ts: new Date(now).toISOString() });
        }

        // Schedule the next poll. Use setTimeout so we don't tight-loop on
        // closed streams.
        if (!closed) {
          setTimeout(tick, POLL_MS);
        }
      };

      // Detect client disconnect via the request signal.
      req.signal.addEventListener("abort", () => {
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });

      // Kick off the first poll after the initial hello.
      setTimeout(tick, POLL_MS);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Disable Nginx/Vercel buffering so frames flush immediately.
      "X-Accel-Buffering": "no",
    },
  });
}
