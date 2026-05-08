/**
 * v3-block-questions — Phase 10e Step 2 (Path 100×).
 *
 * Per-block question selectors for the block-driven session engine.
 * Each "doing" block (anchor / review / stretch) has its own selector
 * that picks the right difficulty + concept set + transfer-context
 * flavor for that block kind.
 *
 * The selectors are *lazy*: questions for a block are generated only
 * when the orchestrator advances into that block, not upfront. This
 * removes the cold-start cost that made `legacyStartSession` slow
 * (which pre-generated WARMUP + GUIDED_PRACTICE + MIXED_CHALLENGE +
 * BOSS_CHECK questions all in `startSession`).
 *
 * Grading-compatible: questions are stored as `SessionQuestion` rows
 * with the same shape the legacy engine writes, so
 * `legacyAnswerQuestion` (still bridged from `session-engine-v3`)
 * grades them seamlessly. Phase mapping (visual only):
 *   anchor   → GUIDED_PRACTICE   (current focus, scaffolded)
 *   review   → WARMUP            (decaying older concepts)
 *   stretch  → BOSS_CHECK        (transfer / novel context)
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  generateQuestionsWithFallback,
  generateFallbackQuestions,
  storeQuestions,
  normalizeQuestions,
} from "@/lib/services/session-engine";
import { pickSpacedRepetitionConcepts } from "@/lib/services/spaced-repetition";
import type { JourneyBlock } from "@/lib/types/path";
import type { PracticeQuestion } from "@/lib/types/study-plan";
import { SessionQuestionPhase as PrismaQPhase } from "@/generated/prisma/enums";

// ─── Public entry point ───────────────────────────────────────────

export type EnsureBlockQuestionsArgs = {
  sessionId: string;
  block: JourneyBlock;
  blockIndex: number;
  studentId: string;
  courseId: string;
  /** Focus concept id when known (anchor/stretch use this). */
  focusConceptId?: string | null;
  /** Topic name for the focus concept — used to seed AI generation. */
  focusTopicName: string;
};

/**
 * Idempotent: if SessionQuestions already exist for the block (matched
 * by `sourceTopicName` for review questions, or by phase for
 * anchor/stretch), do nothing. Otherwise, generate + store the right
 * questions for the block kind.
 *
 * The selector is a no-op for non-doing blocks (teach_back, rest,
 * reflection) — those are calm screens with no questions.
 */
export async function ensureBlockQuestionsV3(
  args: EnsureBlockQuestionsArgs,
): Promise<void> {
  const { block } = args;
  if (block.questionCount === 0) return; // teach_back / rest / reflection

  const existing = await db.sessionQuestion.count({
    where: {
      sessionId: args.sessionId,
      phase: phaseForBlock(block.kind),
    },
  });
  if (existing >= block.questionCount) return;

  switch (block.kind) {
    case "anchor":
      await selectAnchorQuestions(args);
      return;
    case "review":
      await selectReviewQuestions(args);
      return;
    case "stretch":
      await selectStretchQuestions(args);
      return;
    default:
      return;
  }
}

// ─── Per-block selectors ──────────────────────────────────────────

async function selectAnchorQuestions(
  args: EnsureBlockQuestionsArgs,
): Promise<void> {
  const startedAt = Date.now();
  const desiredCount = args.block.questionCount;
  let questions: PracticeQuestion[] = [];

  try {
    questions = await generateQuestionsWithFallback(
      args.studentId,
      args.courseId,
      args.focusTopicName,
      desiredCount,
      "EASY",
      { withHints: true },
    );
  } catch (err) {
    logger.warn("v3-block-questions: anchor generator threw", {
      sessionId: args.sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    questions = await generateFallbackQuestions(
      args.focusTopicName,
      desiredCount,
      "EASY",
      { withHints: true },
    );
  }

  const valid = normalizeQuestions(questions).slice(0, desiredCount);
  const startOrder = await nextSortOrder(args.sessionId);
  // Note: PracticeQuestion doesn't surface the AI-emitted `hint` field
  // through the typed interface, and the new P10e.5 HintProgression
  // UI generates hints on-demand via Pedagogue anyway, so we don't
  // forward static hints here. The session question's `hint` column
  // stays null; the HintProgression "Need a hint?" button is the
  // canonical hint surface.
  await storeQuestions(args.sessionId, "GUIDED_PRACTICE", valid, startOrder, {
    sourceTopicNames: valid.map(() => args.focusTopicName),
  });

  logger.info("v3-block-questions: anchor block populated", {
    sessionId: args.sessionId,
    blockIndex: args.blockIndex,
    questionCount: valid.length,
    durationMs: Date.now() - startedAt,
  });
}

async function selectReviewQuestions(
  args: EnsureBlockQuestionsArgs,
): Promise<void> {
  const startedAt = Date.now();
  const desiredCount = args.block.questionCount;

  // Phase 11 — half-life decay-weighted review picker. Concepts
  // closer to falling below the retention floor surface first. See
  // `src/lib/services/spaced-repetition.ts` for the model.
  let conceptNames: string[] = [];
  try {
    const picks = await pickSpacedRepetitionConcepts({
      studentId: args.studentId,
      courseId: args.courseId,
      count: desiredCount,
      excludeConceptIds: args.focusConceptId ? [args.focusConceptId] : [],
    });
    conceptNames = picks
      .filter(
        (p) =>
          p.conceptName.toLowerCase() !== args.focusTopicName.toLowerCase(),
      )
      .map((p) => p.conceptName);
  } catch {
    /* ignore — fall back to focus concept */
  }

  // Cold-start fallback: if no fragile concepts exist (new student, no
  // mastery history), surface an EASY question on the focus concept
  // as a gentle re-entry. Better than skipping the block entirely.
  if (conceptNames.length === 0) {
    conceptNames = Array(desiredCount).fill(args.focusTopicName);
  }

  // Pad up to desiredCount by reusing the focus concept if we have
  // fewer fragile concepts than needed.
  while (conceptNames.length < desiredCount) {
    conceptNames.push(args.focusTopicName);
  }

  const allValid: PracticeQuestion[] = [];
  const sourceTopicNames: string[] = [];
  for (const conceptName of conceptNames) {
    let qs: PracticeQuestion[] = [];
    try {
      qs = await generateFallbackQuestions(conceptName, 1, "EASY");
    } catch {
      continue;
    }
    const valid = normalizeQuestions(qs).slice(0, 1);
    if (valid.length === 0) continue;
    allValid.push(valid[0]);
    sourceTopicNames.push(conceptName);
  }

  if (allValid.length === 0) {
    logger.warn("v3-block-questions: review block produced no questions", {
      sessionId: args.sessionId,
      desiredCount,
    });
    return;
  }

  const startOrder = await nextSortOrder(args.sessionId);
  await storeQuestions(args.sessionId, "WARMUP", allValid, startOrder, {
    sourceTopicNames,
  });

  logger.info("v3-block-questions: review block populated", {
    sessionId: args.sessionId,
    blockIndex: args.blockIndex,
    questionCount: allValid.length,
    distinctConcepts: new Set(sourceTopicNames).size,
    durationMs: Date.now() - startedAt,
  });
}

async function selectStretchQuestions(
  args: EnsureBlockQuestionsArgs,
): Promise<void> {
  const startedAt = Date.now();
  const desiredCount = args.block.questionCount;
  let questions: PracticeQuestion[] = [];

  // Stretch = HARD difficulty + transfer-context flag. The transfer
  // flag tells the AI to apply the concept in a *novel* scenario
  // (real-world, cross-domain), not a textbook example — this is the
  // closest the legacy generator gets to a true "transfer test"
  // (full Examiner-driven transfer-test mode lands in P9 follow-up).
  try {
    questions = await generateQuestionsWithFallback(
      args.studentId,
      args.courseId,
      args.focusTopicName,
      desiredCount,
      "HARD",
      { transferContext: true },
    );
  } catch (err) {
    logger.warn("v3-block-questions: stretch generator threw", {
      sessionId: args.sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    questions = await generateFallbackQuestions(
      args.focusTopicName,
      desiredCount,
      "HARD",
      { transferContext: true },
    );
  }

  const valid = normalizeQuestions(questions).slice(0, desiredCount);
  const startOrder = await nextSortOrder(args.sessionId);
  await storeQuestions(args.sessionId, "BOSS_CHECK", valid, startOrder, {
    sourceTopicNames: valid.map(() => args.focusTopicName),
  });

  logger.info("v3-block-questions: stretch block populated", {
    sessionId: args.sessionId,
    blockIndex: args.blockIndex,
    questionCount: valid.length,
    durationMs: Date.now() - startedAt,
  });
}

// ─── Helpers ──────────────────────────────────────────────────────

function phaseForBlock(kind: JourneyBlock["kind"]): PrismaQPhase | undefined {
  switch (kind) {
    case "anchor":
      return PrismaQPhase.GUIDED_PRACTICE;
    case "review":
      return PrismaQPhase.WARMUP;
    case "stretch":
      return PrismaQPhase.BOSS_CHECK;
    default:
      return undefined;
  }
}

async function nextSortOrder(sessionId: string): Promise<number> {
  const last = await db.sessionQuestion.findFirst({
    where: { sessionId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  return (last?.sortOrder ?? -1) + 1;
}
