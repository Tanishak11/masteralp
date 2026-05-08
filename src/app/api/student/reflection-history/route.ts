import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getPriorReflectionForSession } from "@/lib/services/reflection-history";

/**
 * GET /api/student/reflection-history?sessionId=...
 *
 * Pillar 8 memory surface — returns the most recent prior reflection
 * the student wrote on the same concept (or, failing that, topic),
 * excluding the current session. Used by the "you've done this
 * before" memory chip in the reflection phase.
 *
 * Returns `{ prior: PriorReflection | null }`. Never errors loudly —
 * a missing prior is the common case and the chip just hides itself.
 */
export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const sessionId = new URL(req.url).searchParams.get("sessionId");
  if (!sessionId) {
    return NextResponse.json({ prior: null });
  }

  const prior = await getPriorReflectionForSession({
    studentId: userId,
    sessionId,
  });
  return NextResponse.json({ prior });
}
