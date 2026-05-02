import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { distillSessionToNotebook } from "@/lib/services/notebook-distillation";

/**
 * POST /api/student/redistill-session/[sessionId] — Phase 19 P19/2 follow-on.
 *
 * Manually re-runs the Notebook distillation pipeline against an
 * already-COMPLETED v3 session that the calling student owns. The
 * primary trigger is automatic (fire-and-forget hook in
 * `advanceBlockV3` when the engine marks a session COMPLETED), but
 * this endpoint exists so:
 *   - QA can verify the loop end-to-end without walking a fresh
 *     session through the UI
 *   - A student who deleted their session-sourced Notebook entry
 *     and later wishes they hadn't can re-trigger
 *
 * The underlying service is idempotent — if a NotebookEntry with a
 * matching `source.refId` is already on the books, it skips. So
 * spamming this is safe.
 *
 * Returns:
 *   { ok: false, reason }       — session missing / not owned / not COMPLETED
 *   { ok: true, entryId | null } — entryId when a fresh row was written;
 *                                  null when idempotency skipped the write
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { sessionId } = await params;

  const session = await db.studySession
    .findUnique({
      where: { id: sessionId },
      select: { studentId: true, status: true },
    })
    .catch(() => null);
  if (!session) {
    return NextResponse.json({ ok: false, reason: "not-found" }, { status: 404 });
  }
  if (session.studentId !== userId) {
    return NextResponse.json({ ok: false, reason: "forbidden" }, { status: 403 });
  }
  if (session.status !== "COMPLETED") {
    return NextResponse.json(
      { ok: false, reason: "not-completed" },
      { status: 409 },
    );
  }

  const entryId = await distillSessionToNotebook(sessionId);
  return NextResponse.json({ ok: true, entryId });
}
