/**
 * Session journey — the block sequencer (plan §4).
 *
 * A session is **not** 10 random questions. It's a 5-block journey of
 * ~22-25 minutes:
 *
 *   Block 1 — Anchor          ~6 min     3-4 Qs, current concept
 *        ↓
 *   Teach-back round          ~2 min     1 open prompt (Reflection)
 *        ↓
 *   Block 2 — Review          ~5 min     2-3 Qs, spaced repetition
 *        ↓
 *   Rest beat                 ~30 sec    Calm screen
 *        ↓
 *   Block 3 — Stretch         ~6 min     2-3 Qs, harder/transfer
 *        ↓
 *   Reflection close          ~3 min     Teach-back + Recap + Memory
 *
 * Pure function. No DB, no agent calls. Given the chosen HeroAction
 * (concept + duration target) it returns the ordered `JourneyBlock[]`
 * the SessionStage renders + advances through.
 *
 * The Examiner agent is briefed at session-start with the question-type
 * distribution this sequencer assigns per block (e.g., 60% MC/short in
 * anchor, 30% derivation/code in stretch, 10% spot-the-error/graph).
 */

import type { HeroAction, JourneyBlock, QuestionTypeKey } from "@/lib/types/path";

export type SessionJourneyOptions = {
  /** Chosen action (defines the focus concept + target duration). */
  action: Pick<HeroAction, "conceptId" | "estimatedMinutes" | "questionCount">;
  /** Concepts the student previously mastered, weighted by decay (used
   *  by Block 2 review). The ordering is "most-decayed first" — the
   *  spaced-repetition picker (P11) will refine. */
  reviewConceptIds: string[];
  /** Total session minutes target (default 25). The sequencer scales
   *  block durations proportionally if a different total is requested. */
  targetMinutes?: number;
};

const DEFAULT_TOTAL_MINUTES = 25;

/**
 * Per-block intent labels — these are the small-caps strings the
 * BlockTitle renders in the corner. Kept here so any change ripples
 * through one place.
 */
export const BLOCK_LABELS: Record<JourneyBlock["kind"], string> = {
  anchor: "anchor",
  teach_back: "teach-back",
  review: "review",
  rest: "rest",
  stretch: "stretch",
  reflection: "reflection",
};

/**
 * Default question-type distributions per block. Examiner reads these
 * via `briefForBlock` to pick variety appropriately. Distributions are
 * relative weights (don't need to sum to 1; consumers normalize).
 */
export const QUESTION_TYPE_DISTRIBUTION: Record<
  JourneyBlock["kind"],
  Partial<Record<QuestionTypeKey, number>>
> = {
  anchor: {
    multiple_choice: 0.4,
    short_answer: 0.3,
    multi_select: 0.15,
    missing_step: 0.15,
  },
  teach_back: {
    open_response: 0.6,
    voice_teach_back: 0.4,
  },
  review: {
    multiple_choice: 0.35,
    drag_match: 0.25,
    short_answer: 0.2,
    spot_error: 0.2,
  },
  rest: {}, // no questions in rest
  stretch: {
    math_derivation: 0.3,
    spot_error: 0.2,
    open_response: 0.2,
    code: 0.15,
    graph_interpret: 0.15,
  },
  reflection: {
    open_response: 0.7,
    voice_teach_back: 0.3,
  },
};

/**
 * Build the ordered block sequence for a session.
 *
 * Block durations sum to `targetMinutes` (default 25). Question counts
 * scale with the action's `questionCount` so a "shorter" alternative
 * action produces a tighter journey.
 */
export function buildSessionJourney(
  opts: SessionJourneyOptions,
): JourneyBlock[] {
  const total = opts.targetMinutes ?? DEFAULT_TOTAL_MINUTES;

  // Proportional minute allocations sum to ~100% of `total`. We round
  // each to integer minutes; small slack absorbed by reflection.
  const anchorMin = Math.max(4, Math.round(total * 0.24));
  const teachBackMin = Math.max(1, Math.round(total * 0.08));
  const reviewMin = Math.max(3, Math.round(total * 0.2));
  const restMin = 1; // 30s rounded up; actual UI uses 30s
  const stretchMin = Math.max(4, Math.round(total * 0.24));
  const reflectionMin = Math.max(
    2,
    total - (anchorMin + teachBackMin + reviewMin + restMin + stretchMin),
  );

  const focusConceptId = opts.action.conceptId ?? null;
  const focusList = focusConceptId ? [focusConceptId] : [];

  // Question count scales with total minutes. Default 9-question
  // session split across the three "doing" blocks (anchor/review/stretch).
  const totalQs = Math.max(5, opts.action.questionCount ?? 9);
  const anchorQs = Math.max(2, Math.round(totalQs * 0.4)); // ~3-4
  const reviewQs = Math.max(1, Math.round(totalQs * 0.3)); // ~2-3
  const stretchQs = Math.max(1, totalQs - anchorQs - reviewQs);

  return [
    {
      kind: "anchor",
      estimatedMinutes: anchorMin,
      questionCount: anchorQs,
      conceptIds: focusList,
      intentLabel: BLOCK_LABELS.anchor,
    },
    {
      kind: "teach_back",
      estimatedMinutes: teachBackMin,
      questionCount: 1,
      conceptIds: focusList,
      intentLabel: BLOCK_LABELS.teach_back,
    },
    {
      kind: "review",
      estimatedMinutes: reviewMin,
      questionCount: reviewQs,
      // Pull from spaced-repetition decayed list; fall back to focus
      // concept if no review pool yet (cold-start).
      conceptIds:
        opts.reviewConceptIds.length > 0
          ? opts.reviewConceptIds.slice(0, reviewQs)
          : focusList,
      intentLabel: BLOCK_LABELS.review,
    },
    {
      kind: "rest",
      estimatedMinutes: restMin,
      questionCount: 0,
      conceptIds: [],
      intentLabel: BLOCK_LABELS.rest,
    },
    {
      kind: "stretch",
      estimatedMinutes: stretchMin,
      questionCount: stretchQs,
      conceptIds: focusList,
      intentLabel: BLOCK_LABELS.stretch,
    },
    {
      kind: "reflection",
      estimatedMinutes: reflectionMin,
      questionCount: 1,
      conceptIds: focusList,
      intentLabel: BLOCK_LABELS.reflection,
    },
  ];
}

/**
 * Brief for the Examiner agent — converts a single block + a target
 * concept into the prompt-side instructions for question generation.
 * Used by the per-question loop (P10) when Curator runs out of pre-
 * picked bank items.
 */
export function briefForBlock(args: {
  block: JourneyBlock;
  conceptId: string;
}): {
  conceptId: string;
  blockKind: JourneyBlock["kind"];
  questionTypeWeights: Partial<Record<QuestionTypeKey, number>>;
  difficultyHint: "easy" | "medium" | "hard";
} {
  const difficultyHint =
    args.block.kind === "anchor"
      ? "easy"
      : args.block.kind === "stretch"
        ? "hard"
        : "medium";
  return {
    conceptId: args.conceptId,
    blockKind: args.block.kind,
    questionTypeWeights: QUESTION_TYPE_DISTRIBUTION[args.block.kind],
    difficultyHint,
  };
}

/**
 * Find the index of the next "doing" block (anchor / review / stretch)
 * after the given block kind. Used by the orchestrator to advance past
 * teach-back / rest / reflection breakpoints.
 */
export function findNextDoingBlockIndex(
  blocks: JourneyBlock[],
  fromIndex: number,
): number | null {
  for (let i = fromIndex + 1; i < blocks.length; i += 1) {
    const k = blocks[i]!.kind;
    if (k === "anchor" || k === "review" || k === "stretch") return i;
  }
  return null;
}
