/**
 * Phase 14 — Zoom transcript webhook helpers.
 *
 * Two surfaces:
 *
 *   1. `verifyZoomSignature(req, body)` — HMAC-validates the Zoom
 *      signature header (`x-zm-signature` + `x-zm-request-timestamp`)
 *      using `ZOOM_WEBHOOK_SECRET`. Returns true if the signature is
 *      valid OR if `ZOOM_WEBHOOK_SECRET` is unset (dev mode).
 *
 *   2. `extractTranscriptChunks(payload)` — converts the Zoom webhook
 *      payload into the orchestrator's `{speaker, text, ts}` shape.
 *
 * Production setup (ops follow-up): create a Zoom Marketplace app,
 * subscribe to the `meeting.recording.transcript_completed` event, and
 * paste the Webhook Secret into `ZOOM_WEBHOOK_SECRET`.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { logger } from "@/lib/logger";
import type { ZoomTranscriptWebhook } from "@/lib/types/lecture";

export interface ChunkSeed {
  speaker: string | null;
  text: string;
  ts: Date;
}

/**
 * Verify a Zoom webhook signature. Returns true on a valid signature
 * OR when `ZOOM_WEBHOOK_SECRET` is unset (dev mode — the mock
 * endpoint takes a different code path).
 */
export function verifyZoomSignature(args: {
  signatureHeader: string | null;
  timestampHeader: string | null;
  rawBody: string;
}): boolean {
  const secret = process.env.ZOOM_WEBHOOK_SECRET;
  if (!secret) {
    logger.warn("ZOOM_WEBHOOK_SECRET unset; accepting webhook unverified (dev mode)");
    return true;
  }
  if (!args.signatureHeader || !args.timestampHeader) return false;

  const message = `v0:${args.timestampHeader}:${args.rawBody}`;
  const hash = createHmac("sha256", secret).update(message).digest("hex");
  const expected = `v0=${hash}`;

  // Constant-time compare.
  const a = Buffer.from(expected);
  const b = Buffer.from(args.signatureHeader);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Extract chunks from a Zoom webhook payload. Tolerant: skips entries
 * with empty text; keeps speaker null when absent.
 */
export function extractTranscriptChunks(
  payload: ZoomTranscriptWebhook,
): ChunkSeed[] {
  const out: ChunkSeed[] = [];
  for (const entry of payload.payload.object.transcript) {
    const text = (entry.text ?? "").trim();
    if (!text) continue;
    let ts: Date;
    if (entry.ts) {
      const parsed = new Date(entry.ts);
      ts = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    } else {
      ts = new Date();
    }
    out.push({
      speaker: entry.speaker ?? null,
      text,
      ts,
    });
  }
  return out;
}

/**
 * Best-effort meeting-id extractor. Zoom sometimes uses `id`,
 * sometimes `meeting_id`, sometimes both.
 */
export function extractZoomMeetingId(
  payload: ZoomTranscriptWebhook,
): string | null {
  const obj = payload.payload.object;
  return obj.meeting_id ?? obj.id ?? null;
}
