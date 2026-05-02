import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { buildSessionJourney } from "@/lib/services/session-journey";
import type { JourneyBlockKind } from "@/lib/types/path";

/**
 * GET /api/mastery-path/session/v3/[sessionId]/recap — Phase 12 P12/1.
 *
 * Returns the lightweight recap payload that powers `ReflectionCard`
 * at the end of a session: total answered, accuracy, wall-clock time,
 * and per-block breakdown bucketed from SessionQuestion.sortOrder.
 *
 * Cheap: one StudySession select + one SessionQuestion findMany. No
 * LLM calls. The student-facing reflection screen polls this once
 * when the reflection block mounts.
 */

type RecapPerBlock = {
  kind: JourneyBlockKind;
  label: string;
  answered: number;
  correct: number;
  accuracyPct: number | null;
};

type RecapResponse = {
  topicName: string;
  totalQuestions: number;
  correctCount: number;
  accuracyPct: number;
  durationMs: number;
  perBlock: RecapPerBlock[];
};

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
      topicName: true,
      conceptId: true,
      startedAt: true,
      completedAt: true,
    },
  });
  if (!session) {
    return NextResponse.json({ error: "session not found" }, { status: 404 });
  }
  if (session.studentId !== userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Build the journey shape directly — recap doesn't need the heavy
  // getSessionStateV3 read (metadata, current question, rescue, etc.).
  const blocks = buildSessionJourney({
    action: {
      conceptId: session.conceptId ?? undefined,
      estimatedMinutes: 25,
      questionCount: 9,
    },
    reviewConceptIds: [],
  });

  const answered = await db.sessionQuestion.findMany({
    where: { sessionId, isCorrect: { not: null } },
    orderBy: { sortOrder: "asc" },
    select: { isCorrect: true, sortOrder: true, answeredAt: true },
  });

  const totalQuestions = answered.length;
  const correctCount = answered.reduce(
    (sum, q) => sum + (q.isCorrect ? 1 : 0),
    0,
  );
  const accuracyPct = totalQuestions > 0
    ? Math.round((correctCount / totalQuestions) * 100)
    : 0;

  // Bucket answered questions into doing-blocks (anchor / review / stretch)
  // by walking the journey in order. Calm blocks (teach_back / rest /
  // reflection) never accumulate SessionQuestion rows even when
  // `buildSessionJourney` reserves a `questionCount` slot for them
  // (teach_back today has questionCount: 1 as a placeholder), so they
  // bucket to zero regardless of cap.
  const CALM_BLOCKS = new Set<JourneyBlockKind>([
    "teach_back",
    "rest",
    "reflection",
  ]);
  const perBlock: RecapPerBlock[] = [];
  let qIdx = 0;
  for (const block of blocks) {
    if (CALM_BLOCKS.has(block.kind)) {
      perBlock.push({
        kind: block.kind,
        label: block.intentLabel,
        answered: 0,
        correct: 0,
        accuracyPct: null,
      });
      continue;
    }
    const cap = block.questionCount;
    const slice = answered.slice(qIdx, qIdx + cap);
    const blockAnswered = slice.length;
    const blockCorrect = slice.reduce(
      (sum, q) => sum + (q.isCorrect ? 1 : 0),
      0,
    );
    perBlock.push({
      kind: block.kind,
      label: block.intentLabel,
      answered: blockAnswered,
      correct: blockCorrect,
      accuracyPct: blockAnswered > 0
        ? Math.round((blockCorrect / blockAnswered) * 100)
        : null,
    });
    qIdx += cap;
  }

  // Wall-clock duration: completedAt - startedAt when set; else
  // last-answered - startedAt; else now - startedAt. Capped at 0.
  const lastAnsweredAt = answered.reduce<Date | null>((latest, q) => {
    if (!q.answeredAt) return latest;
    if (!latest || q.answeredAt > latest) return q.answeredAt;
    return latest;
  }, null);
  const endRef = session.completedAt ?? lastAnsweredAt ?? new Date();
  const durationMs = Math.max(
    0,
    endRef.getTime() - session.startedAt.getTime(),
  );

  const payload: RecapResponse = {
    topicName: session.topicName,
    totalQuestions,
    correctCount,
    accuracyPct,
    durationMs,
    perBlock,
  };

  return NextResponse.json(payload);
}
