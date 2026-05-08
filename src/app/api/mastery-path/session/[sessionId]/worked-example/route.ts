import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { pedagogueAgent } from "@/lib/agents/definitions/council/pedagogue";
import type { AnalysisCardData, AnalysisSection } from "@/lib/types/path";

/**
 * POST /api/mastery-path/session/[sessionId]/worked-example — Phase 10e.2
 *
 * Generates a step-by-step worked example for a SessionQuestion. Used
 * by the Analysis Card's "Show me how" attempt strategy on a wrong
 * answer. Calls Pedagogue with `intent: 'generate_worked_example'`
 * (extended in P10e.1).
 *
 * Body: `{ sessionQuestionId: string }`.
 *
 * Returns: `{ workedExample: AnalysisSection }`.
 *
 * Caches the result onto `SessionQuestion.analysisJson.workedExample`
 * (extends the cached card payload). Subsequent calls short-circuit.
 */

type Body = {
  sessionQuestionId: string;
};

type AnalysisCardWithWorkedExample = AnalysisCardData & {
  workedExample?: AnalysisSection | null;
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

  const sessionQuestionId = body.sessionQuestionId?.trim();
  if (!sessionQuestionId) {
    return NextResponse.json(
      { error: "sessionQuestionId is required" },
      { status: 400 },
    );
  }

  const sq = await db.sessionQuestion.findUnique({
    where: { id: sessionQuestionId },
    include: {
      session: {
        select: {
          id: true,
          studentId: true,
          courseId: true,
          conceptId: true,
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
  if (sq.session.id !== sessionId) {
    return NextResponse.json(
      { error: "question does not belong to this session" },
      { status: 400 },
    );
  }

  // Cache short-circuit: re-use a previously generated worked example.
  const existing = readCachedCard(sq);
  if (existing?.workedExample) {
    return NextResponse.json({ workedExample: existing.workedExample, cached: true });
  }

  const conceptId = sq.session.conceptId ?? `concept_synthetic_${sq.id}`;

  // Pull recent responses (mirrors analyze route — keeps Pedagogue
  // grounded in the student's current state).
  const recent = await db.sessionQuestion
    .findMany({
      where: {
        sessionId: sq.session.id,
        id: { not: sq.id },
        isCorrect: { not: null },
      },
      orderBy: { answeredAt: "desc" },
      take: 10,
      select: { isCorrect: true, confidenceBefore: true },
    })
    .catch(() => []);

  let pKnown = 0.5;
  if (sq.session.conceptId) {
    const cm = await db.conceptMastery
      .findUnique({
        where: {
          studentId_conceptId: {
            studentId: userId,
            conceptId: sq.session.conceptId,
          },
        },
        select: { score: true },
      })
      .catch(() => null);
    if (cm?.score !== undefined && cm.score !== null) {
      pKnown = clamp01(cm.score);
    }
  }

  let workedExample: AnalysisSection;
  try {
    const result = await councilCall({
      agent: pedagogueAgent,
      ctx: { studentId: userId, courseId: sq.session.courseId },
      input: {
        studentId: userId,
        courseId: sq.session.courseId,
        conceptId,
        pKnown,
        recentResponses: recent.map((r) => ({
          isCorrect: r.isCorrect ?? false,
          confidence: r.confidenceBefore ?? null,
        })),
        diagnosis: null,
        intent: "generate_worked_example" as const,
        hintLevel: null,
        priorHints: [],
        questionContext: `Question: ${sq.questionText.slice(0, 1500)}\n\nProduce the full worked solution as steps.`,
      },
    });

    const text = result.output.workedExampleMarkdown;
    if (!text || text.trim().length === 0) {
      throw new Error("Pedagogue returned empty workedExampleMarkdown");
    }
    workedExample = {
      textMarkdown: text,
      generatedBy: "pedagogue:worked_example",
    };
  } catch (err) {
    logger.error("/api/mastery-path/session/worked-example: Pedagogue failed", {
      sessionQuestionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "atlas is taking a breath — try again" },
      { status: 500 },
    );
  }

  // Best-effort cache write — extends the existing analysisJson with
  // the worked example. Falls through silently if migration pending.
  try {
    const merged: AnalysisCardWithWorkedExample = {
      ...(existing ??
        ({
          questionId: sq.id,
          isCorrect: sq.isCorrect ?? false,
          header: "",
          whyOrWhatHappened: { textMarkdown: "", generatedBy: "fallback" },
          tip: null,
          trick: null,
          referBackTo: null,
          connectsTo: {
            prereqConcept: null,
            downstreamConcept: null,
            examConcept: null,
            generatedBy: "fallback",
          },
          commonPitfall: null,
          peerVoice: null,
          verifierVerdict: null,
          cachedAt: new Date().toISOString(),
        } satisfies AnalysisCardData)),
      workedExample,
    };
    await db.sessionQuestion.update({
      where: { id: sq.id },
      data: {
        analysisJson: merged as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    logger.warn(
      "/api/mastery-path/session/worked-example: cache write failed (ok if migration pending)",
      {
        sessionQuestionId,
        error: err instanceof Error ? err.message : String(err),
      },
    );
  }

  return NextResponse.json({ workedExample, cached: false });
}

function readCachedCard(sq: {
  analysisJson: unknown;
}): AnalysisCardWithWorkedExample | null {
  if (!sq.analysisJson || typeof sq.analysisJson !== "object") return null;
  return sq.analysisJson as AnalysisCardWithWorkedExample;
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0.5;
  return Math.min(Math.max(n, 0), 1);
}
