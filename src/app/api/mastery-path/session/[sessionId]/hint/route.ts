import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { pedagogueAgent } from "@/lib/agents/definitions/council/pedagogue";
import type {
  AnalysisCardData,
  HintLevel,
  HintProgressionState,
} from "@/lib/types/path";

/**
 * POST /api/mastery-path/session/[sessionId]/hint — Phase 10e.2
 *
 * 3-level Pedagogue progressive hints. Per the user's design choice,
 * each level fires its own Pedagogue call (more contextual, but ~3x the
 * cost of a single batch generation). Prior hints are passed as
 * `priorHints` so Pedagogue can build on them without repeating.
 *
 * Body: `{ sessionQuestionId: string, level: 1 | 2 | 3 }`.
 *
 * Returns: `{ hint: { level, textMarkdown }, hintsUsed, hints: HintProgressionState['hints'] }`.
 *
 * Caches all generated hints onto
 * `SessionQuestion.analysisJson.hintProgression` so subsequent loads of
 * the same question (e.g., navigating back) replay the same hints
 * without re-spending Pedagogue budget.
 */

type Body = {
  sessionQuestionId: string;
  level: 1 | 2 | 3;
};

type AnalysisCardWithHints = AnalysisCardData & {
  hintProgression?: HintProgressionState | null;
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
  const level = body.level;
  if (!sessionQuestionId) {
    return NextResponse.json(
      { error: "sessionQuestionId is required" },
      { status: 400 },
    );
  }
  if (level !== 1 && level !== 2 && level !== 3) {
    return NextResponse.json(
      { error: "level must be 1, 2, or 3" },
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

  // Read prior hints from cache (so the new call has context + so we
  // can short-circuit if this exact level was already generated).
  const existing = readCachedCard(sq);
  const cached = existing?.hintProgression;
  const priorHintObjs = cached?.hints ?? [];
  const priorHints = priorHintObjs.map((h) => h.textMarkdown);

  // Short-circuit: this level was already generated — just return it.
  const alreadyGenerated = priorHintObjs.find((h) => h.level === level);
  if (alreadyGenerated) {
    return NextResponse.json({
      hint: alreadyGenerated,
      hintsUsed: priorHintObjs.length,
      hints: priorHintObjs,
      cached: true,
    });
  }

  // Per-level fetches must be sequential — student requests level 2
  // only after level 1 reveals. If they jump ahead, fill missing
  // intermediate levels first.
  if (level > 1 && priorHintObjs.length < level - 1) {
    return NextResponse.json(
      {
        error: `request earlier hint levels first (have ${priorHintObjs.length}, need ${level - 1} before level ${level})`,
      },
      { status: 409 },
    );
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

  let hintText: string;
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
        intent: "generate_hint" as const,
        hintLevel: level,
        priorHints: priorHints.slice(-2),
        questionContext: `Question: ${sq.questionText.slice(0, 1500)}`,
      },
    });
    const text = result.output.hintText;
    if (!text || text.trim().length === 0) {
      throw new Error("Pedagogue returned empty hintText");
    }
    hintText = text;
  } catch (err) {
    logger.error("/api/mastery-path/session/hint: Pedagogue failed", {
      sessionQuestionId,
      level,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "atlas is taking a breath — try again" },
      { status: 500 },
    );
  }

  const newHint: HintProgressionState["hints"][number] = {
    level: level as HintLevel,
    textMarkdown: hintText,
  };
  const updatedHints = [...priorHintObjs, newHint];
  const newProgression: HintProgressionState = {
    questionId: sq.id,
    hintsUsed: updatedHints.length,
    hints: updatedHints,
  };

  // Best-effort cache write
  try {
    const merged: AnalysisCardWithHints = {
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
      hintProgression: newProgression,
    };
    await db.sessionQuestion.update({
      where: { id: sq.id },
      data: {
        analysisJson: merged as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    logger.warn(
      "/api/mastery-path/session/hint: cache write failed (ok if migration pending)",
      {
        sessionQuestionId,
        error: err instanceof Error ? err.message : String(err),
      },
    );
  }

  return NextResponse.json({
    hint: newHint,
    hintsUsed: newProgression.hintsUsed,
    hints: newProgression.hints,
    cached: false,
  });
}

function readCachedCard(sq: {
  analysisJson: unknown;
}): AnalysisCardWithHints | null {
  if (!sq.analysisJson || typeof sq.analysisJson !== "object") return null;
  return sq.analysisJson as AnalysisCardWithHints;
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0.5;
  return Math.min(Math.max(n, 0), 1);
}
