import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { pedagogueAgent } from "@/lib/agents/definitions/council/pedagogue";
import type { AnalysisCardData } from "@/lib/types/path";

/**
 * GET /api/mastery-path/session/[sessionId]/pedagogue-ribbon — Phase 10e.5
 *
 * Returns the Pedagogue's strategy `reasoningLine` for a given
 * SessionQuestion — used by the PedagogueRibbon banner *during* the
 * question (not after). Cached on `analysisJson.pedagogueRibbon` so the
 * student can navigate back without re-spending Pedagogue budget.
 *
 * Query: `?questionId=<sessionQuestionId>`.
 *
 * Returns: `{ reasoningLine: string, strategy: string, cached: boolean }`.
 */

type CachedRibbon = {
  reasoningLine: string;
  strategy: string;
  cachedAt: string;
};

type AnalysisCardWithRibbon = AnalysisCardData & {
  pedagogueRibbon?: CachedRibbon | null;
};

export async function GET(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { sessionId } = await params;
  const url = new URL(req.url);
  const questionId = url.searchParams.get("questionId")?.trim();
  if (!questionId) {
    return NextResponse.json(
      { error: "questionId query param is required" },
      { status: 400 },
    );
  }

  const sq = await db.sessionQuestion.findUnique({
    where: { id: questionId },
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

  // Cache short-circuit
  const existing = readCachedCard(sq);
  if (existing?.pedagogueRibbon) {
    return NextResponse.json({
      reasoningLine: existing.pedagogueRibbon.reasoningLine,
      strategy: existing.pedagogueRibbon.strategy,
      cached: true,
    });
  }

  const conceptId = sq.session.conceptId ?? `concept_synthetic_${sq.id}`;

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

  let reasoningLine = "";
  let strategy = "scaffolded_practice";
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
        intent: "pick_strategy" as const,
        hintLevel: null,
        priorHints: [],
        questionContext: null,
      },
    });
    reasoningLine = result.output.reasoningLine ?? "";
    strategy = result.output.strategy;
  } catch (err) {
    logger.warn("/api/mastery-path/session/pedagogue-ribbon: call failed", {
      questionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { reasoningLine: "", strategy: "", cached: false },
      { status: 200 },
    );
  }

  // Best-effort cache
  try {
    const merged: AnalysisCardWithRibbon = {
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
      pedagogueRibbon: {
        reasoningLine,
        strategy,
        cachedAt: new Date().toISOString(),
      },
    };
    await db.sessionQuestion.update({
      where: { id: sq.id },
      data: { analysisJson: merged as unknown as Prisma.InputJsonValue },
    });
  } catch (err) {
    logger.warn(
      "/api/mastery-path/session/pedagogue-ribbon: cache write failed",
      { questionId, error: err instanceof Error ? err.message : String(err) },
    );
  }

  return NextResponse.json({ reasoningLine, strategy, cached: false });
}

function readCachedCard(sq: {
  analysisJson: unknown;
}): AnalysisCardWithRibbon | null {
  if (!sq.analysisJson || typeof sq.analysisJson !== "object") return null;
  return sq.analysisJson as AnalysisCardWithRibbon;
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0.5;
  return Math.min(Math.max(n, 0), 1);
}
