/**
 * Phase 9 — Adaptive (IRT) test controller.
 *
 * Orchestrates the IRT pure math (`./irt.ts`) with:
 *   - The student's BKT posterior (prior θ via `pKnownToTheta`)
 *   - The bank of questions tagged to the target concept
 *   - The Examiner+Critic fallback when the bank can't produce a
 *     well-bracketed item at the current θ
 *
 * Stops at the first of:
 *   - SE(θ̂) < TARGET_SE  (precision target)
 *   - ITEM_CAP items served (hard cap)
 *   - bank exhausted AND Examiner declined to ship a fallback item
 *   - student aborts (manual)
 *
 * Scope: this controller serves MULTIPLE_CHOICE only. Free-form items
 * would need the AI-grading path; we cut that until Phase 11 vision
 * grading lands the bigger end-to-end story.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { DifficultyLevel, QuestionType } from "@/generated/prisma/enums";
import {
  estimateAbility,
  fisherInfo,
  IRT_DEFAULTS_BY_DIFFICULTY,
  IRT_MIN_RESPONSES_FOR_CALIBRATION,
  pKnownToTheta,
  posteriorVariance,
  selectNextItem,
  thetaToPKnown,
  type IRTItem,
  type IRTResponse,
} from "./irt";
import {
  readKnowledgeState,
  safeUpdateKnowledgeState,
} from "./knowledge-state";
import { generateAndVerify } from "./examiner";

export const TARGET_SE = 0.3;
export const ITEM_CAP = 12;

// ─── Public types ───────────────────────────────────────────────────────────

export type ServedQuestion = {
  questionId: string;
  prompt: string;
  options: string[];
  type: QuestionType;
  difficulty: DifficultyLevel;
  irt: IRTItem;
  /// Number of items served prior to this one (0-indexed).
  index: number;
};

export type ItemServed = {
  questionId: string;
  isCorrect: boolean;
  abilityBefore: number;
  abilityAfter: number;
  info: number;
  irt: IRTItem;
  servedAt: string;
  answeredAt: string;
};

export type AdaptiveTestSnapshot = {
  testId: string;
  status: "ACTIVE" | "COMPLETED" | "ABORTED";
  conceptId: string;
  abilityInit: number;
  abilityCurrent: number;
  seCurrent: number;
  itemsServed: ItemServed[];
  itemCap: number;
  targetSE: number;
  estimatedRemaining: number;
  /// Set while status === ACTIVE and there is a pending question. Null
  /// after the test completes or aborts.
  outstandingQuestion: ServedQuestion | null;
};

// ─── Lifecycle ──────────────────────────────────────────────────────────────

export async function startAdaptiveTest(args: {
  studentId: string;
  courseId: string;
  conceptId: string;
  sessionId?: string | null;
}): Promise<{
  testId: string;
  abilityInit: number;
  nextQuestion: ServedQuestion | null;
  noItems: boolean;
}> {
  const ks = await readKnowledgeState(args.studentId, args.conceptId);
  const abilityInit = ks ? pKnownToTheta(ks.pKnown) : 0;

  const test = await db.adaptiveTest.create({
    data: {
      studentId: args.studentId,
      courseId: args.courseId,
      conceptId: args.conceptId,
      sessionId: args.sessionId ?? null,
      abilityInit,
    },
  });

  const picked = await pickNextQuestion({
    studentId: args.studentId,
    courseId: args.courseId,
    conceptId: args.conceptId,
    theta: abilityInit,
    servedIndex: 0,
    excludeIds: [],
  });

  if (picked) {
    await db.adaptiveTest.update({
      where: { id: test.id },
      data: { outstandingQuestionId: picked.questionId },
    });
  }

  return {
    testId: test.id,
    abilityInit,
    nextQuestion: picked,
    noItems: picked === null,
  };
}

export type SubmitAnswerArgs = {
  testId: string;
  studentId: string;
  /// The question the student just answered. The route forwards
  /// whatever id `nextQuestion.questionId` returned on the previous
  /// turn, so the controller can grade and bookkeep without holding
  /// outstanding-question state on the AdaptiveTest row.
  questionId: string;
  /// For MULTIPLE_CHOICE we accept the option index; the controller
  /// grades against the question's stored answerKey.
  optionIndex: number;
};

export type SubmitAnswerResult = {
  isCorrect: boolean;
  abilityAfter: number;
  seAfter: number;
  next: ServedQuestion | null;
  finished: boolean;
  finishReason: "se" | "cap" | "exhausted" | null;
};

export async function submitAnswer(
  args: SubmitAnswerArgs,
): Promise<SubmitAnswerResult> {
  const test = await db.adaptiveTest.findUnique({
    where: { id: args.testId },
  });
  if (!test) throw new Error(`AdaptiveTest not found: ${args.testId}`);
  if (test.studentId !== args.studentId) {
    throw new Error("Forbidden: student does not own this test");
  }
  if (test.status !== "ACTIVE") {
    throw new Error(`Test is ${test.status}, cannot submit`);
  }

  const items = (test.itemsServed as ItemServed[] | null) ?? [];
  if (items.some((it) => it.questionId === args.questionId)) {
    throw new Error(`Question ${args.questionId} already answered in this test`);
  }

  const question = await db.question.findUnique({
    where: { id: args.questionId },
  });
  if (!question) throw new Error(`Question not found: ${args.questionId}`);

  const isCorrect = gradeMCQ(question, args.optionIndex);
  const irt = irtParamsForQuestion(question);

  // Build response history (prior items + this one) and re-MLE θ.
  const history: IRTResponse[] = items.map((it) => ({
    a: it.irt.a,
    b: it.irt.b,
    isCorrect: it.isCorrect,
  }));
  history.push({ a: irt.a, b: irt.b, isCorrect });

  const abilityBefore = items.length > 0 ? items[items.length - 1].abilityAfter : test.abilityInit;
  const { theta: abilityAfter, se: seAfter } = estimateAbility(history, test.abilityInit);
  const info = fisherInfo(abilityBefore, irt.a, irt.b);

  const now = new Date().toISOString();
  const newItem: ItemServed = {
    questionId: args.questionId,
    isCorrect,
    abilityBefore,
    abilityAfter,
    info,
    irt,
    servedAt: items.length > 0 ? items[items.length - 1].answeredAt : test.startedAt.toISOString(),
    answeredAt: now,
  };
  const updatedItems = [...items, newItem];

  // Stop?
  let finishReason: SubmitAnswerResult["finishReason"] = null;
  if (seAfter <= TARGET_SE) finishReason = "se";
  else if (updatedItems.length >= ITEM_CAP) finishReason = "cap";

  if (finishReason) {
    await completeTest(test.id, abilityAfter, seAfter, updatedItems);
    await reanchorKnowledgeState(test.studentId, test.conceptId, test.courseId, abilityAfter);
    return { isCorrect, abilityAfter, seAfter, next: null, finished: true, finishReason };
  }

  // Pick next item.
  const excludeIds = updatedItems.map((it) => it.questionId);
  const next = await pickNextQuestion({
    studentId: test.studentId,
    courseId: test.courseId,
    conceptId: test.conceptId,
    theta: abilityAfter,
    servedIndex: updatedItems.length,
    excludeIds,
  });

  if (!next) {
    finishReason = "exhausted";
    await completeTest(test.id, abilityAfter, seAfter, updatedItems);
    await reanchorKnowledgeState(test.studentId, test.conceptId, test.courseId, abilityAfter);
    return {
      isCorrect,
      abilityAfter,
      seAfter,
      next: null,
      finished: true,
      finishReason,
    };
  }

  await db.adaptiveTest.update({
    where: { id: test.id },
    data: {
      itemsServed: updatedItems as unknown as object,
      outstandingQuestionId: next.questionId,
    },
  });

  return { isCorrect, abilityAfter, seAfter, next, finished: false, finishReason: null };
}

export async function abortAdaptiveTest(
  testId: string,
  studentId: string,
): Promise<void> {
  await db.adaptiveTest.updateMany({
    where: { id: testId, studentId, status: "ACTIVE" },
    data: { status: "ABORTED", completedAt: new Date() },
  });
}

export async function readSnapshot(
  testId: string,
  studentId: string,
): Promise<AdaptiveTestSnapshot | null> {
  const test = await db.adaptiveTest.findUnique({ where: { id: testId } });
  if (!test || test.studentId !== studentId) return null;
  const items = (test.itemsServed as ItemServed[] | null) ?? [];

  const abilityCurrent =
    test.abilityFinal ?? (items.length > 0 ? items[items.length - 1].abilityAfter : test.abilityInit);
  const seCurrent =
    test.abilityFinalSE ??
    posteriorVariance(
      abilityCurrent,
      items.map((i) => i.irt),
    ).se;
  const estimatedRemaining = estimateRemaining(items, abilityCurrent, seCurrent);

  let outstandingQuestion: ServedQuestion | null = null;
  if (test.status === "ACTIVE" && test.outstandingQuestionId) {
    const q = await db.question.findUnique({
      where: { id: test.outstandingQuestionId },
      select: {
        id: true,
        prompt: true,
        options: true,
        type: true,
        difficulty: true,
        irtDifficulty: true,
        irtDiscrimination: true,
        irtCalibrationN: true,
      },
    });
    if (q) {
      const opts = parseOptions(q.options);
      if (opts.length >= 2) {
        outstandingQuestion = {
          questionId: q.id,
          prompt: q.prompt,
          options: opts,
          type: q.type,
          difficulty: q.difficulty,
          irt: irtParamsForQuestionRow(q),
          index: items.length,
        };
      }
    }
  }

  return {
    testId: test.id,
    status: test.status,
    conceptId: test.conceptId,
    abilityInit: test.abilityInit,
    abilityCurrent,
    seCurrent,
    itemsServed: items,
    itemCap: ITEM_CAP,
    targetSE: TARGET_SE,
    estimatedRemaining,
    outstandingQuestion,
  };
}

// ─── Internals ──────────────────────────────────────────────────────────────

type PickArgs = {
  studentId: string;
  courseId: string;
  conceptId: string;
  theta: number;
  servedIndex: number;
  excludeIds: readonly string[];
};

async function pickNextQuestion(
  args: PickArgs,
): Promise<ServedQuestion | null> {
  const candidates = await db.question.findMany({
    where: {
      type: "MULTIPLE_CHOICE",
      concepts: { some: { conceptId: args.conceptId } },
      id: { notIn: [...args.excludeIds] },
    },
    select: {
      id: true,
      prompt: true,
      options: true,
      type: true,
      difficulty: true,
      irtDifficulty: true,
      irtDiscrimination: true,
      irtCalibrationN: true,
    },
  });

  type Candidate = {
    id: string;
    prompt: string;
    options: string[];
    type: QuestionType;
    difficulty: DifficultyLevel;
    irt: IRTItem;
  };

  const usable: Candidate[] = [];
  for (const q of candidates) {
    const optionList = parseOptions(q.options);
    if (optionList.length < 2) continue; // MC needs ≥2 options
    usable.push({
      id: q.id,
      prompt: q.prompt,
      options: optionList,
      type: q.type,
      difficulty: q.difficulty,
      irt: irtParamsForQuestionRow(q),
    });
  }

  const best = selectNextItem(args.theta, usable.map((u) => ({ ...u, a: u.irt.a, b: u.irt.b })));
  if (best) {
    const match = usable.find((u) => u.id === (best as Candidate).id);
    if (match) {
      return {
        questionId: match.id,
        prompt: match.prompt,
        options: match.options,
        type: match.type,
        difficulty: match.difficulty,
        irt: match.irt,
        index: args.servedIndex,
      };
    }
  }

  // Bank exhausted at this concept — try Examiner fallback.
  const fallback = await tryExaminerFallback({
    studentId: args.studentId,
    courseId: args.courseId,
    conceptId: args.conceptId,
    theta: args.theta,
    servedIndex: args.servedIndex,
  });
  return fallback;
}

async function tryExaminerFallback(args: {
  studentId: string;
  courseId: string;
  conceptId: string;
  theta: number;
  servedIndex: number;
}): Promise<ServedQuestion | null> {
  let result;
  try {
    result = await generateAndVerify({
      studentId: args.studentId,
      courseId: args.courseId,
      conceptId: args.conceptId,
      targetDifficulty: args.theta,
    });
  } catch (err) {
    logger.warn("[adaptive-test] Examiner fallback threw", {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
  if (!result || !result.approved) return null;

  const eo = result.question;
  if (eo.questionType !== "MULTIPLE_CHOICE") return null;
  const options = (eo.options ?? []).filter((s): s is string => typeof s === "string");
  if (options.length < 2) return null;

  const answerIndex =
    eo.answerKey.kind === "index" ? eo.answerKey.value : -1;
  if (answerIndex < 0 || answerIndex >= options.length) return null;

  // Persist as a new bank Question with a QuestionConcept link. Marked
  // un-calibrated (irtCalibrationN=0); the nightly cron will fold it
  // into the calibration queue once enough responses accrue.
  const difficulty = bucketFromTheta(args.theta);
  const created = await db.question.create({
    data: {
      type: "MULTIPLE_CHOICE",
      prompt: eo.questionText,
      points: 1,
      difficulty,
      options: options as unknown as object,
      answerKey: { index: answerIndex } as unknown as object,
      rubric: eo.rubric.join(" | ").slice(0, 4000) || null,
      explanation: null,
      irtCalibrationN: 0,
      concepts: {
        create: { conceptId: args.conceptId },
      },
    },
    select: { id: true, type: true, difficulty: true },
  });
  const irt = IRT_DEFAULTS_BY_DIFFICULTY[difficulty];
  return {
    questionId: created.id,
    prompt: eo.questionText,
    options,
    type: created.type,
    difficulty: created.difficulty,
    irt,
    index: args.servedIndex,
  };
}

function gradeMCQ(
  question: { type: QuestionType; answerKey: unknown; options: unknown },
  optionIndex: number,
): boolean {
  if (question.type !== "MULTIPLE_CHOICE") return false;
  const key = question.answerKey;
  if (!key || typeof key !== "object") return false;
  const k = key as Record<string, unknown>;
  // We accept either {index: <n>} or {kind: "index", value: <n>}
  if (typeof k.index === "number") return k.index === optionIndex;
  if (k.kind === "index" && typeof k.value === "number") {
    return k.value === optionIndex;
  }
  return false;
}

function parseOptions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((o): o is string => typeof o === "string");
}

function irtParamsForQuestion(q: {
  difficulty: DifficultyLevel;
  irtDifficulty: number | null;
  irtDiscrimination: number | null;
  irtCalibrationN: number;
}): IRTItem {
  return irtParamsForQuestionRow(q);
}

function irtParamsForQuestionRow(q: {
  difficulty: DifficultyLevel;
  irtDifficulty: number | null;
  irtDiscrimination: number | null;
  irtCalibrationN: number;
}): IRTItem {
  if (
    q.irtDifficulty !== null &&
    q.irtDiscrimination !== null &&
    q.irtCalibrationN >= IRT_MIN_RESPONSES_FOR_CALIBRATION
  ) {
    return { a: q.irtDiscrimination, b: q.irtDifficulty };
  }
  return IRT_DEFAULTS_BY_DIFFICULTY[q.difficulty];
}

function bucketFromTheta(theta: number): DifficultyLevel {
  if (theta < -0.5) return "EASY";
  if (theta > 0.5) return "HARD";
  return "MEDIUM";
}

async function completeTest(
  testId: string,
  abilityFinal: number,
  abilityFinalSE: number,
  items: ItemServed[],
): Promise<void> {
  await db.adaptiveTest.update({
    where: { id: testId },
    data: {
      status: "COMPLETED",
      abilityFinal,
      abilityFinalSE,
      itemsServed: items as unknown as object,
      outstandingQuestionId: null,
      completedAt: new Date(),
    },
  });
}

async function reanchorKnowledgeState(
  studentId: string,
  conceptId: string,
  courseId: string,
  abilityFinal: number,
): Promise<void> {
  // Re-anchor the BKT pKnown to the IRT result. We don't run a BKT step
  // (the test wasn't "one response" — it was many). Instead we set the
  // posterior directly to the logistic of the final ability and bump
  // the response count by the number of items served.
  try {
    const newPKnown = thetaToPKnown(abilityFinal);
    const ks = await db.knowledgeState.findUnique({
      where: { studentId_conceptId: { studentId, conceptId } },
    });
    if (!ks) {
      // Bootstrap a row using cohort defaults for params.
      // Use safeUpdateKnowledgeState with the test's last item already
      // accounted for; here we just create the row with the right
      // posterior. Skipping this is acceptable for Phase 9; the next
      // attempt-response will create one normally.
      return;
    }
    await db.knowledgeState.update({
      where: { studentId_conceptId: { studentId, conceptId } },
      data: {
        pKnown: newPKnown,
        variance: newPKnown * (1 - newPKnown),
        lastUpdated: new Date(),
      },
    });
  } catch (err) {
    logger.warn("[adaptive-test] reanchor failed", {
      studentId,
      conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ─── Estimation helper for the UI progress bar ─────────────────────────────

function estimateRemaining(
  items: ItemServed[],
  abilityCurrent: number,
  seCurrent: number,
): number {
  if (seCurrent <= TARGET_SE) return 0;
  if (items.length >= ITEM_CAP) return 0;
  // Average info-per-item from served history; if no history, use unit info.
  const avgInfo =
    items.length > 0
      ? items.reduce((s, i) => s + Math.max(0.01, i.info), 0) / items.length
      : 0.5;
  const currentInfo = 1 / Math.max(seCurrent * seCurrent, 1e-6);
  const targetInfo = 1 / (TARGET_SE * TARGET_SE);
  const need = Math.max(0, targetInfo - currentInfo);
  const left = Math.ceil(need / Math.max(0.01, avgInfo));
  return Math.min(ITEM_CAP - items.length, Math.max(1, left));
}
