/**
 * Phase 14 — dev-only mock that mimics the Zoom transcript webhook.
 *
 * Lets a developer (or the eval smoke script) feed transcript chunks
 * into an active session without provisioning a Zoom Marketplace app.
 * Auth: requires PROFESSOR / STAFF — same gate as the lecture-live
 * pages, so a student can't spam transcript chunks.
 *
 * Body shape:
 *   { sessionId: string, chunks: [{ speaker?: string, text: string, ts?: string }] }
 *
 * Returns the count of chunks ingested.
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  forbidden,
} from "@/lib/api-utils";
import { ingestTranscriptChunk } from "@/lib/services/lecture/orchestrator";

export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  sessionId: z.string().min(1),
  chunks: z
    .array(
      z.object({
        speaker: z.string().nullable().optional(),
        text: z.string().min(1).max(4000),
        ts: z.string().nullable().optional(),
      }),
    )
    .min(1)
    .max(100),
});

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const role = authResult.session.user.role;
  if (role !== "PROFESSOR" && role !== "MASTERALP_STAFF") {
    return forbidden("Only professors / staff may post mock transcript chunks");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON body");
  }
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(`Invalid request: ${parsed.error.message.slice(0, 200)}`);
  }

  let ingested = 0;
  for (const chunk of parsed.data.chunks) {
    const ts = chunk.ts ? new Date(chunk.ts) : new Date();
    await ingestTranscriptChunk({
      sessionId: parsed.data.sessionId,
      speaker: chunk.speaker ?? null,
      text: chunk.text,
      ts: Number.isNaN(ts.getTime()) ? new Date() : ts,
    });
    ingested++;
  }
  return NextResponse.json({ ok: true, ingested });
}
