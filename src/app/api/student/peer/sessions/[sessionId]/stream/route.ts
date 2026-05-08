/**
 * Phase 19 — GET /api/student/peer/sessions/[sessionId]/stream
 *
 * SSE stream. Subscribes the caller to the session's pub/sub channel
 * and pushes typed events: `message`, `peer_joined`, `peer_left`,
 * `ended`, `graded`. Sends a heartbeat every 25s to keep proxies happy.
 *
 * Auth: caller must be a participant in the session.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  publish,
  subscribe,
} from "@/lib/services/peer/orchestrator";
import { tryPair } from "@/lib/services/peer/matcher";
import type { PeerOrchestratorEvent } from "@/lib/types/peer";

export const dynamic = "force-dynamic";
export const maxDuration = 1800; // 30min cap on a single connection

export async function GET(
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
    select: {
      id: true,
      kind: true,
      status: true,
      participantIds: true,
    },
  });
  if (!dbSession) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!dbSession.participantIds.includes(session.user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Opportunistic: if this is a WAITING REAL session, try to pair.
  if (dbSession.kind === "REAL" && dbSession.status === "WAITING") {
    const pair = await tryPair({ requestSessionId: sessionId });
    if (pair.paired) {
      // Notify both sides — emit peer_joined.
      const refreshed = await db.peerSession.findUnique({
        where: { id: sessionId },
        select: { participantIds: true },
      });
      if (refreshed) {
        publish(sessionId, {
          type: "peer_joined",
          sessionId,
          participantIds: refreshed.participantIds,
        });
      }
    }
  }

  const encoder = new TextEncoder();
  let heartbeatId: ReturnType<typeof setInterval> | null = null;
  let unsubscribe: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: PeerOrchestratorEvent) => {
        const payload = `data: ${JSON.stringify(event)}\n\n`;
        controller.enqueue(encoder.encode(payload));
      };
      // Initial hello so EventSource fires `open`.
      controller.enqueue(encoder.encode(": connected\n\n"));

      unsubscribe = subscribe(sessionId, { enqueue: send });
      heartbeatId = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          /* ignore */
        }
      }, 25_000);
    },
    cancel() {
      if (heartbeatId) clearInterval(heartbeatId);
      if (unsubscribe) unsubscribe();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
