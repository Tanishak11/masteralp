import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * GET /api/mastery-path/session/v3/[sessionId]/version — Phase 10e.6
 *
 * Page-level routing helper. Returns `{ version: 1 | 2 | 3 }` so the
 * /session/[sessionId]/page.tsx can decide whether to render the v3
 * orchestrator or the legacy SessionPlayer.
 *
 * Owner-checked. 404 for unknown sessions.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { sessionId } = await params;

  const row = await db.studySession.findUnique({
    where: { id: sessionId },
    select: { studentId: true, sessionVersion: true },
  });
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (row.studentId !== userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json({ version: row.sessionVersion });
}
