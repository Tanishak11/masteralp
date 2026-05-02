import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { advanceBlockV3 } from "@/lib/services/session-engine-v3";

/**
 * POST /api/mastery-path/session/v3/[sessionId]/advance-block — Phase 10e.6
 *
 * Bumps `currentBlockIndex`. Used by the orchestrator when a non-doing
 * block (teach_back / rest / reflection) finishes its calm screen.
 *
 * Returns: `SessionStateV3`.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { sessionId } = await params;

  try {
    const state = await advanceBlockV3(sessionId, userId);
    return NextResponse.json(state);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "forbidden") {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    logger.error("/api/mastery-path/session/v3/advance-block: failed", {
      sessionId,
      error: msg,
    });
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
