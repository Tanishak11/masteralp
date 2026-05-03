import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  buildAnalysisCard,
  type AnalysisBuilderInput,
} from "@/lib/services/analysis-card-builder";
import { streamAnalysisCard } from "@/lib/services/analysis-card-streamer";
import type { AnalysisCardData, QuestionTypeKey } from "@/lib/types/path";

/**
 * POST /api/mastery-path/session/analyze — Phase 10 (Path 100×).
 *
 * Per-question Analysis Card endpoint. Given a `sessionQuestionId` (the
 * question the student just submitted on), this:
 *
 *   1. Loads the SessionQuestion + parent StudySession
 *   2. Pulls BKT pKnown for the focus concept (if available)
 *   3. Pulls up to 20 most recent same-session responses for Diagnostician
 *   4. Calls `buildAnalysisCard` (5 council agents in parallel)
 *   5. Returns the assembled `AnalysisCardData` JSON
 *   6. Best-effort caches the payload to `SessionQuestion.analysisJson`
 *      (graceful no-op if the migration hasn't been applied yet)
 *
 * The cached payload short-circuits subsequent calls so a re-open of the
 * same question — including spaced-repetition resurfacing later — doesn't
 * re-spend agent budget.
 */

type Body = {
  sessionQuestionId: string;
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

  const sessionQuestionId = body.sessionQuestionId?.trim();
  if (!sessionQuestionId) {
    return NextResponse.json(
      { error: "sessionQuestionId is required" },
      { status: 400 },
    );
  }

  // Pull the question + its parent session in one shot. We need the
  // session for the studentId scope check + the focus concept.
  const sq = await db.sessionQuestion.findUnique({
    where: { id: sessionQuestionId },
    include: {
      session: {
        select: {
          id: true,
          studentId: true,
          courseId: true,
          conceptId: true,
          topicId: true,
          topicName: true,
        },
      },
    },
  });

  if (!sq) {
    return NextResponse.json({ error: "question not found" }, { status: 404 });
  }
  if (sq.session.studentId !== userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (sq.isCorrect === null || sq.isCorrect === undefined) {
    return NextResponse.json(
      { error: "question not yet answered" },
      { status: 409 },
    );
  }

  // ─── Cache check ─────────────────────────────────────────────
  // If an analysisJson payload already exists, return it directly. The
  // payload is treated as immutable per question — re-running agents on
  // the same answered question wastes budget without changing the card.
  const cached = readCachedAnalysis(sq);
  if (cached) {
    return NextResponse.json({ card: cached, cached: true });
  }

  // ─── Concept resolution ────────────────────────────────────
  const conceptId = sq.session.conceptId ?? null;
  let conceptName: string | null = null;
  if (conceptId) {
    const concept = await db.concept
      .findUnique({ where: { id: conceptId }, select: { name: true } })
      .catch(() => null);
    conceptName = concept?.name ?? null;
  }
  if (!conceptName && sq.session.topicName) {
    // Old sessions sometimes have topicName set to a raw concept CUID
    // (see session-engine-v3 resolveTopicNameOnRead). Don't leak that
    // shape into the analysis card chips — leave conceptName null and
    // let downstream pickers fall back to a generic label.
    conceptName = looksLikeConceptCuid(sq.session.topicName)
      ? null
      : sq.session.topicName;
  }

  // ─── pKnown from BKT (best-effort) ─────────────────────────
  let pKnown = 0.5;
  if (conceptId) {
    const cm = await db.conceptMastery
      .findUnique({
        where: {
          studentId_conceptId: { studentId: userId, conceptId },
        },
        select: { score: true },
      })
      .catch(() => null);
    if (cm?.score !== undefined && cm.score !== null) {
      pKnown = clamp01(cm.score);
    }
  }

  // ─── Recent responses (up to 20) for Diagnostician ────────
  const recent = await db.sessionQuestion
    .findMany({
      where: {
        sessionId: sq.session.id,
        id: { not: sq.id },
        isCorrect: { not: null },
      },
      orderBy: { answeredAt: "desc" },
      take: 20,
      select: {
        id: true,
        isCorrect: true,
        confidenceBefore: true,
        timeToAnswerMs: true,
      },
    })
    .catch(() => []);

  // ─── Normalize the question + answer into builder input ───
  const questionType = inferQuestionType(sq.questionType ?? null);
  const options = parseOptions(sq.options);
  const correctAnswer = pickCorrectAnswer({
    correctIndex: sq.correctIndex,
    correctAnswerText: sq.correctAnswer,
  });
  const studentAnswer = pickStudentAnswer({
    selectedIndex: sq.selectedIndex,
    studentAnswerText: sq.studentAnswer,
    fallbackToCorrect: correctAnswer,
  });
  const studentConfidence = clampLikert(sq.confidenceBefore);

  const builderInput: AnalysisBuilderInput = {
    questionId: sq.id,
    questionText: sq.questionText,
    questionType,
    options,
    correctAnswer,
    studentAnswer,
    isCorrect: sq.isCorrect,
    studentConfidence,
    conceptId,
    conceptName,
    recentResponses: recent.map((r) => ({
      questionId: r.id,
      isCorrect: r.isCorrect ?? false,
      confidence: clampLikertOrNull(r.confidenceBefore),
      timeMs: r.timeToAnswerMs ?? null,
      errorTag: null,
    })),
    pKnown,
    contextLine: "",
    rubric: [],
    streakDays: null,
    recentPaceMinutesPerDay: null,
  };

  // ─── Branch: SSE stream vs one-shot JSON ──────────────────
  // Phase 10e.3: clients that send `accept: text/event-stream` get the
  // section-by-section reveal; legacy clients (one-shot fetch) get the
  // assembled JSON in one response.
  const accept = req.headers.get("accept") ?? "";
  const wantsStream = accept.includes("text/event-stream");

  if (wantsStream) {
    const ctxForStream = { studentId: userId, courseId: sq.session.courseId };
    const sessionQuestionDbId = sq.id;
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          try {
            controller.enqueue(
              encoder.encode(
                `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
              ),
            );
          } catch {
            // Controller may already be closed (client disconnected);
            // swallow to avoid the noisy unhandled-rejection storm.
          }
        };
        let finalCard: AnalysisCardData | null = null;
        try {
          for await (const ev of streamAnalysisCard(builderInput, ctxForStream)) {
            send(ev.kind, ev);
            if (ev.kind === "done") finalCard = ev.card;
          }
        } catch (err) {
          send("error", {
            kind: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        } finally {
          if (finalCard) {
            try {
              await db.sessionQuestion.update({
                where: { id: sessionQuestionDbId },
                data: {
                  analysisJson: finalCard as unknown as Prisma.InputJsonValue,
                },
              });
            } catch (err) {
              logger.warn(
                "/api/mastery-path/session/analyze (stream): cache write failed",
                {
                  sessionQuestionId: sessionQuestionDbId,
                  error: err instanceof Error ? err.message : String(err),
                },
              );
            }
          }
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }

  // ─── One-shot JSON path (legacy / non-streaming clients) ──
  let card: AnalysisCardData;
  try {
    card = await buildAnalysisCard(builderInput, {
      studentId: userId,
      courseId: sq.session.courseId,
    });
  } catch (err) {
    logger.error("/api/mastery-path/session/analyze: builder threw", {
      sessionQuestionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "atlas is taking a breath — try again" },
      { status: 500 },
    );
  }

  // ─── Best-effort cache write ──────────────────────────────
  // The migration adding `analysisJson` may not yet be applied on every
  // environment. Wrap in try/catch so a missing-column doesn't poison
  // the response.
  try {
    await db.sessionQuestion.update({
      where: { id: sq.id },
      data: { analysisJson: card as unknown as Prisma.InputJsonValue },
    });
  } catch (err) {
    logger.warn(
      "/api/mastery-path/session/analyze: cache write failed (ok if migration pending)",
      {
        sessionQuestionId,
        error: err instanceof Error ? err.message : String(err),
      },
    );
  }

  return NextResponse.json({ card, cached: false });
}

// ─── Helpers ──────────────────────────────────────────────────────

function readCachedAnalysis(sq: {
  analysisJson: unknown;
}): AnalysisCardData | null {
  // The Prisma client typing exposes `analysisJson: Prisma.JsonValue | null`.
  // We trust the writer (this same route) to have written a valid card
  // shape and return it without re-validating.
  if (!sq.analysisJson || typeof sq.analysisJson !== "object") return null;
  const candidate = sq.analysisJson as AnalysisCardData;
  if (!candidate.questionId || !candidate.header) return null;
  return candidate;
}

function inferQuestionType(t: string | null): QuestionTypeKey {
  if (!t) return "short_answer";
  const upper = t.toUpperCase();
  if (upper === "MULTIPLE_CHOICE") return "multiple_choice";
  if (upper === "MULTIPLE_SELECT") return "multi_select";
  if (upper === "SHORT_ANSWER") return "short_answer";
  if (upper === "LONG_ANSWER") return "open_response";
  if (upper === "TRUE_FALSE") return "multiple_choice";
  return "short_answer";
}

function parseOptions(raw: unknown): string[] | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === "string");
  }
  return null;
}

function pickCorrectAnswer(args: {
  correctIndex: number | null;
  correctAnswerText: string;
}):
  | { kind: "index"; value: number }
  | { kind: "text"; value: string } {
  if (args.correctIndex !== null && args.correctIndex !== undefined) {
    return { kind: "index", value: Math.max(0, args.correctIndex) };
  }
  return { kind: "text", value: args.correctAnswerText ?? "" };
}

function pickStudentAnswer(args: {
  selectedIndex: number | null;
  studentAnswerText: string | null;
  fallbackToCorrect:
    | { kind: "index"; value: number }
    | { kind: "text"; value: string };
}):
  | { kind: "index"; value: number }
  | { kind: "text"; value: string } {
  if (args.selectedIndex !== null && args.selectedIndex !== undefined) {
    return { kind: "index", value: Math.max(0, args.selectedIndex) };
  }
  if (args.studentAnswerText !== null && args.studentAnswerText !== undefined) {
    return { kind: "text", value: args.studentAnswerText };
  }
  return args.fallbackToCorrect;
}

function clampLikert(n: number | null | undefined): 1 | 2 | 3 | 4 | 5 {
  if (n === null || n === undefined || Number.isNaN(n)) return 3;
  const r = Math.round(n);
  if (r <= 1) return 1;
  if (r >= 5) return 5;
  return r as 1 | 2 | 3 | 4 | 5;
}

function clampLikertOrNull(n: number | null | undefined): 1 | 2 | 3 | 4 | 5 | null {
  if (n === null || n === undefined) return null;
  return clampLikert(n);
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0.5;
  return Math.min(Math.max(n, 0), 1);
}

/**
 * Detect a cuid2-shaped string. Used to suppress raw-CUID display
 * leaks (see PerQuestionLoop.looksLikeCuid for the same pattern).
 */
function looksLikeConceptCuid(value: string): boolean {
  return /^c[a-z0-9]{20,}$/.test(value.trim());
}
