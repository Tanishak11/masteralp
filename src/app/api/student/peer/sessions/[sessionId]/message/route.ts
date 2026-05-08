/**
 * Phase 19 — POST /api/student/peer/sessions/[sessionId]/message
 *
 * Body: `{ text }`. Appends to the session's transcript, publishes a
 * `message` event to subscribers. For SYNTHETIC sessions, kicks the
 * synthetic-peer agent and publishes its response as a second
 * message.
 *
 * Auth: caller must be a participant.
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { publishMessage } from "@/lib/services/peer/orchestrator";
import {
  generateSyntheticPeerTurn,
  resolveConceptName,
} from "@/lib/services/peer/synthetic-runner";
import type { TranscriptMessage } from "@/lib/types/peer";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  text: z.string().min(1).max(4000),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { sessionId } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid body", details: parsed.error.issues },
      { status: 400 },
    );
  }

  const dbSession = await db.peerSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      kind: true,
      status: true,
      participantIds: true,
      conceptId: true,
      courseId: true,
      transcript: true,
    },
  });
  if (!dbSession) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!dbSession.participantIds.includes(session.user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (dbSession.status !== "ACTIVE") {
    return NextResponse.json(
      { error: `Session is ${dbSession.status}` },
      { status: 409 },
    );
  }

  // Append student turn.
  const studentMessage: TranscriptMessage = {
    role: "student",
    authorId: session.user.id,
    ts: new Date().toISOString(),
    text: parsed.data.text,
  };
  const transcript = ((dbSession.transcript as unknown as TranscriptMessage[]) ?? []).concat(
    studentMessage,
  );

  await db.peerSession.update({
    where: { id: sessionId },
    data: { transcript: transcript as unknown as object },
  });
  publishMessage(sessionId, studentMessage);

  // Synthetic peers respond inline. Real peers wait for the partner's POST.
  if (dbSession.kind === "SYNTHETIC" && dbSession.conceptId) {
    const conceptName = await resolveConceptName(dbSession.conceptId);
    const peerTurn = await generateSyntheticPeerTurn({
      studentId: session.user.id,
      courseId: dbSession.courseId,
      conceptId: dbSession.conceptId,
      conceptName,
      recentTranscript: transcript,
      studentLastTurn: parsed.data.text,
    });
    if (peerTurn) {
      const updated = transcript.concat(peerTurn);
      await db.peerSession.update({
        where: { id: sessionId },
        data: { transcript: updated as unknown as object },
      });
      publishMessage(sessionId, peerTurn);
    }
  }

  return NextResponse.json({ ok: true });
}
