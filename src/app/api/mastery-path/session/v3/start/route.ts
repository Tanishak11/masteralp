import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import {
  startSessionV3,
  SessionEngineError,
  SessionGenerationError,
} from "@/lib/services/session-engine-v3";

/**
 * POST /api/mastery-path/session/v3/start — Phase 10e.6
 *
 * Body: `{ courseId, action: { conceptId?, topicName?, estimatedMinutes,
 * questionCount }, reviewConceptIds?, missionId? }`.
 *
 * Returns: `SessionStateV3` on success, `{ error: { code, message } }` on
 * failure with a typed code the client can map to a copy variant.
 */

type Body = {
  courseId: string;
  action: {
    conceptId?: string;
    topicName?: string;
    estimatedMinutes: number;
    questionCount: number;
  };
  reviewConceptIds?: string[];
  missionId?: string;
};

export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "invalid json" } },
      { status: 400 },
    );
  }

  if (!body.courseId || !body.action) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_REQUEST",
          message: "courseId and action are required",
        },
      },
      { status: 400 },
    );
  }

  try {
    const state = await startSessionV3(userId, body.courseId, {
      action: {
        conceptId: body.action.conceptId,
        topicName: body.action.topicName,
        estimatedMinutes: body.action.estimatedMinutes,
        questionCount: body.action.questionCount,
      },
      reviewConceptIds: body.reviewConceptIds,
      missionId: body.missionId,
    });
    return NextResponse.json(state);
  } catch (err) {
    logger.error("/api/mastery-path/session/v3/start: failed", {
      userId,
      courseId: body.courseId,
      error: err instanceof Error ? err.message : String(err),
      code: err instanceof SessionEngineError ? err.code : "UNKNOWN",
    });
    if (err instanceof SessionGenerationError) {
      return NextResponse.json(
        {
          error: {
            code: err.code,
            message:
              "Atlas couldn't prepare your first question. Try again in a moment.",
          },
        },
        { status: 503 },
      );
    }
    if (err instanceof SessionEngineError) {
      return NextResponse.json(
        { error: { code: err.code, message: err.message } },
        { status: 500 },
      );
    }
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL",
          message: "could not start session",
        },
      },
      { status: 500 },
    );
  }
}
