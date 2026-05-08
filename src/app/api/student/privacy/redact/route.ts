import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

/**
 * UX Wave 6 — Per-row redaction.
 *
 * Soft-deletes an AgentMemory row, or marks a LearningEvent payload
 * as redacted (the row stays for analytics but the payload's content
 * fields are zeroed). Logs a PRIVACY_REDACTION event so the audit
 * trail is preserved.
 *
 * NOTE: payload zeroing is best-effort (we only know which keys to
 * zero from the SUMMARIZED_KEYS list). For a full audit + GDPR-grade
 * scrub, the data export endpoint is the source of truth.
 */

const SUMMARIZED_KEYS = ["summary", "title", "topic", "conceptName", "answer", "transcript"];

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { source, id } = (await req.json()) as { source?: string; id?: string };
  if (!source || !id) {
    return NextResponse.json({ error: "Missing source or id" }, { status: 400 });
  }

  if (source === "agent-memory") {
    const memory = await db.agentMemory.findUnique({
      where: { id },
      select: { studentId: true },
    });
    if (memory?.studentId !== userId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    await db.agentMemory.update({
      where: { id },
      data: { deletedAt: new Date(), content: "[redacted]" },
    });
    logger.info("privacy: row redacted", { userId, source, id });
    return NextResponse.json({ success: true });
  }

  if (source === "learning-event") {
    const event = await db.learningEvent.findUnique({
      where: { id },
      select: { userId: true, payload: true },
    });
    if (event?.userId !== userId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const original = (event.payload as Record<string, unknown> | null) ?? {};
    const redacted: Record<string, unknown> = { ...original, _redacted: true };
    for (const key of SUMMARIZED_KEYS) {
      if (key in redacted) redacted[key] = "[redacted]";
    }
    await db.learningEvent.update({
      where: { id },
      data: { payload: redacted as object },
    });
    logger.info("privacy: row redacted", { userId, source, id });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Unknown source" }, { status: 400 });
}
