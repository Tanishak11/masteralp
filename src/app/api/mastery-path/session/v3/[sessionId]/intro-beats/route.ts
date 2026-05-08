import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { saveIntroBeatsV3 } from "@/lib/services/session-engine-v3";
import type { SessionMood } from "@/lib/types/path";

/**
 * POST /api/mastery-path/session/v3/[sessionId]/intro-beats — Phase 10e.6
 *
 * Persists the student's MoodPicker / WarmupPrompt / GoalPreview
 * choices onto `StudySession.metadata`. Used by the orchestrator's
 * intro choreography.
 *
 * Body: `{ mood?, warmupRetrievalText?, goalPreviewText? }` — partial
 * patch; only the supplied fields are written.
 *
 * Returns: `SessionStateV3`.
 */

type Body = {
  mood?: SessionMood;
  warmupRetrievalText?: string;
  goalPreviewText?: string;
};

export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { sessionId } = await params;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  try {
    const state = await saveIntroBeatsV3(sessionId, userId, body);
    return NextResponse.json(state);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "forbidden") {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    logger.error("/api/mastery-path/session/v3/intro-beats: failed", {
      sessionId,
      error: msg,
    });
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
