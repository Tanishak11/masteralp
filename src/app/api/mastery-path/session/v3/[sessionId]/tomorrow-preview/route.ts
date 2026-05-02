import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { pickSpacedRepetitionConcepts } from "@/lib/services/spaced-repetition";

/**
 * GET /api/mastery-path/session/v3/[sessionId]/tomorrow-preview — Phase 12 P12/3.
 *
 * One calm sentence the ReflectionCard surfaces before the student
 * leaves: "Tomorrow we'll touch X again." Sourced from the student's
 * spaced-repetition queue (most-due concept the current session
 * didn't focus on); falls back to the current topic.
 *
 * Cheap — uses the existing `pickSpacedRepetitionConcepts` service,
 * no LLM call. Returns `{ sentence, source }` so the client can style
 * the line differently if it ever wants to surface why we picked it.
 */

type Source = "spaced_repetition" | "topic_continuation";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { sessionId } = await params;

  const session = await db.studySession.findUnique({
    where: { id: sessionId },
    select: {
      studentId: true,
      courseId: true,
      conceptId: true,
      topicName: true,
    },
  });
  if (!session) {
    return NextResponse.json({ error: "session not found" }, { status: 404 });
  }
  if (session.studentId !== userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Try the spaced-repetition picker first — exclude the current
  // focus concept so we suggest something *new* to revisit.
  let pick: { conceptName: string } | null = null;
  try {
    const picks = await pickSpacedRepetitionConcepts({
      studentId: userId,
      courseId: session.courseId,
      count: 1,
      excludeConceptIds: session.conceptId ? [session.conceptId] : [],
    });
    pick = picks[0] ?? null;
  } catch (err) {
    logger.warn("/tomorrow-preview: SR picker failed", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  let sentence: string;
  let source: Source;
  if (pick) {
    sentence = `Tomorrow we'll touch ${pick.conceptName} again.`;
    source = "spaced_repetition";
  } else {
    sentence = `Tomorrow we'll keep building on ${session.topicName}.`;
    source = "topic_continuation";
  }

  return NextResponse.json({ sentence, source });
}
