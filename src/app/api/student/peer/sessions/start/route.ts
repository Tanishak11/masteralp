/**
 * Phase 19 — POST /api/student/peer/sessions/start
 *
 * Body: `{ kind: "SYNTHETIC"|"REAL", courseId?, conceptId? }`.
 *
 * SYNTHETIC: creates an ACTIVE session immediately.
 * REAL: enqueues a WAITING session, then attempts a `tryPair` with
 *       the existing queue. Returns the session id either way; the
 *       client polls / SSE-subscribes to wait for status flip.
 *
 * Auth: any authenticated user.
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import {
  createSyntheticSession,
  enqueueRealPeerRequest,
  tryPair,
} from "@/lib/services/peer/matcher";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  kind: z.enum(["SYNTHETIC", "REAL"]),
  courseId: z.string().nullable().optional(),
  conceptId: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid body", details: parsed.error.issues },
      { status: 400 },
    );
  }

  if (parsed.data.kind === "SYNTHETIC") {
    const { sessionId } = await createSyntheticSession({
      studentId: session.user.id,
      courseId: parsed.data.courseId ?? null,
      conceptId: parsed.data.conceptId ?? null,
    });
    return NextResponse.json(
      { sessionId, status: "ACTIVE", kind: "SYNTHETIC" },
      { status: 201 },
    );
  }

  // REAL: enqueue + immediate match attempt.
  const { sessionId } = await enqueueRealPeerRequest({
    studentId: session.user.id,
    courseId: parsed.data.courseId ?? null,
    conceptId: parsed.data.conceptId ?? null,
  });
  const pair = await tryPair({ requestSessionId: sessionId });
  return NextResponse.json(
    {
      sessionId,
      status: pair.paired ? "ACTIVE" : "WAITING",
      kind: "REAL",
    },
    { status: 201 },
  );
}
