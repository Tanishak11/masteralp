import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import {
  askTutor,
  type TutorTurn,
  type TutorAskOptions,
} from "@/lib/services/concept-tutor";

/**
 * POST /api/mastery-path/atlas/chat
 *
 * Atlas-on-Path chat. Wraps the existing tutor pipeline (`askTutor`) so
 * the new Path-embedded chat surface gets RAG-grounded answers + citations
 * for free.
 *
 * Request body:
 *   {
 *     courseId: string,
 *     question: string,
 *     conceptId?: string,           // optional: scope to a concept
 *     history?: TutorTurn[],        // last few turns for multi-turn context
 *     mode?: TutorMode              // optional: caller-picked tutor mode.
 *                                   //   When omitted, defaults to
 *                                   //   "explain" (the most general).
 *                                   //   Auto-routing classifier ships in P5e.
 *   }
 *
 * Response: JSON { answer, citations, suggestedTopic? }.
 *
 * Streaming is intentionally deferred — the existing `askTutor` returns
 * a complete answer. The client (`AtlasChat`) renders the perceived-stream
 * effect (typewriter) so the UX feels alive without needing a full
 * server-stream rewrite. True SSE streaming via `orchestrator-stream.ts`
 * lands in P5e.
 */

type Body = {
  courseId: string;
  question: string;
  conceptId?: string;
  history?: TutorTurn[];
};

export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const question = body.question?.trim();
  const courseId = body.courseId?.trim();
  if (!question || !courseId) {
    return NextResponse.json(
      { error: "courseId and question are required" },
      { status: 400 },
    );
  }

  const opts: TutorAskOptions = {
    studentId: userId,
    courseId,
    question,
    conceptId: body.conceptId,
    history: (body.history ?? []).slice(-6), // bounded multi-turn
  };

  try {
    const answer = await askTutor(opts);
    return NextResponse.json(answer);
  } catch (err) {
    logger.error("/api/mastery-path/atlas/chat: askTutor failed", {
      userId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "atlas is taking a breath — try again" },
      { status: 500 },
    );
  }
}
