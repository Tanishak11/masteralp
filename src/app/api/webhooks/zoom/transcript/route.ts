/**
 * Phase 14 — Zoom transcript webhook entry point.
 *
 * Verifies the Zoom signature (or accepts unverified in dev mode),
 * resolves the meeting id to a `LectureSession`, and ingests every
 * chunk through the orchestrator. Returns 200 fast — Zoom retries on
 * non-2xx, and we do NOT want concept-matching latency to push them
 * into a backoff loop. Failed chunks are logged.
 */

import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import {
  extractTranscriptChunks,
  extractZoomMeetingId,
  verifyZoomSignature,
} from "@/lib/integrations/zoom-transcript";
import {
  getActiveSessionForZoomMeeting,
  ingestTranscriptChunk,
} from "@/lib/services/lecture/orchestrator";
import { ZoomTranscriptWebhookSchema } from "@/lib/types/lecture";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const verified = verifyZoomSignature({
    signatureHeader: req.headers.get("x-zm-signature"),
    timestampHeader: req.headers.get("x-zm-request-timestamp"),
    rawBody,
  });
  if (!verified) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = ZoomTranscriptWebhookSchema.parse(JSON.parse(rawBody));
  } catch (err) {
    logger.warn("zoom webhook: invalid payload", {
      err: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }

  const meetingId = extractZoomMeetingId(parsed);
  if (!meetingId) {
    return NextResponse.json({ error: "no meeting id" }, { status: 400 });
  }

  const session = await getActiveSessionForZoomMeeting(meetingId);
  if (!session) {
    // No active session for this meeting — return 200 so Zoom doesn't
    // retry, but log it so we can spot orphaned events in /ops.
    logger.info("zoom webhook: no active session for meeting", { meetingId });
    return NextResponse.json({ ok: true, accepted: false });
  }

  const chunks = extractTranscriptChunks(parsed);
  let ingested = 0;
  for (const chunk of chunks) {
    try {
      await ingestTranscriptChunk({
        sessionId: session.id,
        speaker: chunk.speaker,
        text: chunk.text,
        ts: chunk.ts,
      });
      ingested++;
    } catch (err) {
      logger.warn("zoom webhook: ingest failure", {
        sessionId: session.id,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return NextResponse.json({ ok: true, ingested });
}
