import { requireAuth, isErrorResponse } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

const connections = new Map<string, Set<ReadableStreamDefaultController>>();

export function notifyUser(userId: string, data: Record<string, unknown>) {
  const controllers = connections.get(userId);
  if (!controllers) return;

  const payload = `data: ${JSON.stringify(data)}\n\n`;
  const dead: ReadableStreamDefaultController[] = [];

  for (const controller of controllers) {
    try {
      controller.enqueue(new TextEncoder().encode(payload));
    } catch {
      dead.push(controller);
    }
  }

  for (const c of dead) {
    controllers.delete(c);
  }
  if (controllers.size === 0) {
    connections.delete(userId);
  }
}

export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const stream = new ReadableStream({
    start(controller) {
      if (!connections.has(userId)) {
        connections.set(userId, new Set());
      }
      connections.get(userId)!.add(controller);

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(new TextEncoder().encode(": heartbeat\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 30_000);

      controller.enqueue(
        new TextEncoder().encode(`data: ${JSON.stringify({ type: "connected" })}\n\n`)
      );
    },
    cancel() {
      const set = connections.get(userId);
      if (set) {
        for (const c of set) {
          try { c.close(); } catch { /* already closed */ }
        }
        connections.delete(userId);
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
