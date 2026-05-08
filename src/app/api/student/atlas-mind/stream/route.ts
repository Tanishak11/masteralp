import { auth } from "@/lib/auth";
import { fetchActivitySince } from "@/lib/services/atlas-mind/activity-stream";

/**
 * UX Wave 7 — SSE feed for live council activity.
 *
 * Streams Atlas-Mind activity rows to the client as they appear in the
 * DB. Implementation is server-poll + push: we poll the same three
 * sources the W3 teaser used every 3 seconds, emit only rows newer
 * than the last cursor we sent. The client maintains a single
 * EventSource connection and appends events to the panel feed.
 *
 * Connection lifetime: closes when the client disconnects, when the
 * student logs out (no session = empty stream), or after the
 * MAX_DURATION soft cap (15 min) so cron-restarted Vercel functions
 * aren't held open forever.
 */

const POLL_INTERVAL_MS = 3000;
const MAX_DURATION_MS = 15 * 60 * 1000;

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("data: {\"error\":\"unauthorized\"}\n\n", {
      status: 401,
      headers: { "Content-Type": "text/event-stream" },
    });
  }
  const studentId = session.user.id;
  const startedAt = Date.now();
  let cursor = new Date(Date.now() - 60 * 1000); // last 60s as initial backfill

  // Closed-state shared between start() and cancel(). When the client
  // disconnects, cancel() flips this and clears the interval. The
  // interval body checks before every enqueue so a stale tick can
  // never call into a closed controller (which throws ERR_INVALID_STATE
  // and crashes the dev server with an unhandled rejection).
  let closed = false;
  let interval: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      function safeEnqueue(chunk: Uint8Array) {
        if (closed) return;
        try {
          controller.enqueue(chunk);
        } catch {
          // Controller transitioned to closed between our check and the
          // enqueue — likely a client disconnect mid-tick. Mark closed
          // so subsequent ticks no-op cleanly.
          closed = true;
          if (interval) clearInterval(interval);
        }
      }
      function send(event: string, data: unknown) {
        safeEnqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      }

      // Initial frame so the client knows the stream is alive.
      send("hello", { ts: new Date().toISOString() });

      interval = setInterval(async () => {
        if (closed) return;
        if (Date.now() - startedAt > MAX_DURATION_MS) {
          send("timeout", { ts: new Date().toISOString() });
          if (interval) clearInterval(interval);
          closed = true;
          try {
            controller.close();
          } catch {
            /* already closed */
          }
          return;
        }
        try {
          const items = await fetchActivitySince(studentId, cursor);
          if (closed) return;
          if (items.length > 0) {
            for (const item of items) {
              send("activity", item);
            }
            cursor = new Date(items[items.length - 1]!.ts);
          } else {
            // heartbeat so proxies don't kill the connection
            safeEnqueue(encoder.encode(`: hb\n\n`));
          }
        } catch (err) {
          send("error", { message: err instanceof Error ? err.message : "unknown" });
        }
      }, POLL_INTERVAL_MS);
    },
    cancel() {
      // Client disconnected (browser tab closed, navigation, network
      // drop). Stop the poller; otherwise it keeps firing into a dead
      // controller and crashes the process with ERR_INVALID_STATE.
      closed = true;
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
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
