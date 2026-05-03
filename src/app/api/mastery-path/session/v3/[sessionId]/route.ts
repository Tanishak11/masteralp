import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import {
  getSessionStateV3,
  SessionEngineError,
  SessionForbiddenError,
  SessionGenerationError,
  SessionNotFoundError,
  SessionVersionMismatchError,
} from "@/lib/services/session-engine-v3";

/**
 * GET /api/mastery-path/session/v3/[sessionId] — Phase 10e.6
 *
 * Returns the v3 state for the session (owner-checked). Errors come
 * back as `{ error: { code, message, ...extras } }` with typed codes
 * the orchestrator uses to pick a retry copy variant.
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
    if (err instanceof SessionNotFoundError) {
      return NextResponse.json(
        { error: { code: err.code, message: "session not found" } },
        { status: 404 },
      );
    }
    if (err instanceof SessionForbiddenError) {
      return NextResponse.json(
        { error: { code: err.code, message: "forbidden" } },
        { status: 403 },
      );
    }
    if (err instanceof SessionVersionMismatchError) {
      return NextResponse.json(
        {
          error: {
            code: err.code,
            message: "session is not v3 — use legacy endpoints",
            legacy: true,
          },
        },
        { status: 409 },
      );
    }
    if (err instanceof SessionGenerationError) {
      logger.error("/api/mastery-path/session/v3/[sessionId]: generation failed", {
        sessionId,
        error: err.message,
      });
      return NextResponse.json(
        {
          error: {
            code: err.code,
            message:
              "Atlas couldn't prepare the next question. Tap retry to try again.",
          },
        },
        { status: 503 },
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("/api/mastery-path/session/v3/[sessionId]: failed", {
      sessionId,
      error: msg,
      code: err instanceof SessionEngineError ? err.code : "UNKNOWN",
    });
    return NextResponse.json(
      { error: { code: "INTERNAL", message: "internal" } },
      { status: 500 },
    );
  }
}
