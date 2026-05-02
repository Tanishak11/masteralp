import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { getSessionStateV3 } from "@/lib/services/session-engine-v3";

/**
 * GET /api/mastery-path/session/v3/[sessionId] — Phase 10e.6
 *
 * Returns the v3 state for the session (owner-checked). Throws 404
 * for unknown sessions, 403 for cross-student access, 409 for
 * sessionVersion ≠ 3.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { sessionId } = await params;

  try {
    const state = await getSessionStateV3(sessionId, userId);
    return NextResponse.json(state);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("not found")) {
      return NextResponse.json({ error: "session not found" }, { status: 404 });
    }
    if (msg === "forbidden") {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    if (msg.includes("not 3")) {
      return NextResponse.json(
        { error: "session is not v3 — use legacy endpoints", legacy: true },
        { status: 409 },
      );
    }
    logger.error("/api/mastery-path/session/v3/[sessionId]: failed", {
      sessionId,
      error: msg,
    });
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
