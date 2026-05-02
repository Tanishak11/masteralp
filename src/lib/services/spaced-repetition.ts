/**
 * spaced-repetition — Phase 11 (Path 100×).
 *
 * Decay-weighted review picker for the v3 session's `review` block.
 * Replaces the legacy `getFragileConcepts` window-filter (which only
 * checks "mastery between 0.4 and 0.85") with a proper half-life model
 * that prioritizes concepts about to fall below the retention floor.
 *
 * Per plan §5.2:
 *
 *   half_life_days = 2 + 12 × mastery
 *   weight         = 1 − 0.5^(days_since_assessed / half_life)
 *
 * Higher weight = more decayed = more urgent to surface. The picker
 * returns the top-N concepts sorted by weight, optionally filtered by
 * exam-coverage relevance.
 *
 * Pure function — no agent calls. The caller (v3-block-questions
 * `selectReviewQuestions`) feeds the picked concepts into
 * `generateFallbackQuestions` to build the actual review questions.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { MasteryLevel } from "@/generated/prisma/enums";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// ─── Public API ───────────────────────────────────────────────────

export type SpacedRepetitionPick = {
  conceptId: string;
  conceptName: string;
  /** 0..1 — decay weight, higher = more urgent. */
  weight: number;
  /** 0..1 — current mastery score. */
  masteryScore: number;
  /** Days since `lastAssessedAt`. Null when never assessed. */
  daysSinceAssessed: number | null;
};

export type SpacedRepetitionPickerArgs = {
  studentId: string;
  courseId: string;
  /** Max concepts to return. Defaults to 3 (matches review block question count). */
  count?: number;
  /** Concept IDs to exclude (typically the current focus concept so review
   *  doesn't surface the same concept the student is actively practicing). */
  excludeConceptIds?: string[];
  /** Min mastery floor — concepts below this aren't review candidates
   *  (the student needs to learn them, not review them). Default 0.3. */
  minMastery?: number;
};

/**
 * Pick the top-N concepts most due for review, ordered by half-life
 * decay weight. Skips concepts the student has never reached PROFICIENT
 * on, and concepts in `excludeConceptIds`.
 *
 * Returns an empty array when the student has no review-eligible
 * concepts yet (cold-start case — the caller should fall back to the
 * focus concept).
 */
export async function pickSpacedRepetitionConcepts(
  args: SpacedRepetitionPickerArgs,
): Promise<SpacedRepetitionPick[]> {
  const count = args.count ?? 3;
  const minMastery = args.minMastery ?? 0.3;
  const excludeSet = new Set(args.excludeConceptIds ?? []);

  let candidates: Array<{
    conceptId: string;
    score: number;
    lastAssessedAt: Date | null;
    concept: { name: string };
  }>;
  try {
    candidates = await db.conceptMastery.findMany({
      where: {
        studentId: args.studentId,
        courseId: args.courseId,
        score: { gte: minMastery },
        // Concepts ever reached PROFICIENT or MASTERED — these are the
        // ones worth reviewing. Anything still NOT_STARTED / LEARNING
        // belongs in `anchor`, not `review`.
        level: { in: [MasteryLevel.PROFICIENT, MasteryLevel.MASTERED] },
      },
      select: {
        conceptId: true,
        score: true,
        lastAssessedAt: true,
        concept: { select: { name: true } },
      },
    });
  } catch (err) {
    logger.warn("spaced-repetition: candidate query failed", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }

  const now = Date.now();
  const picks: SpacedRepetitionPick[] = candidates
    .filter((c) => !excludeSet.has(c.conceptId))
    .map((c) => {
      const daysSinceAssessed =
        c.lastAssessedAt !== null
          ? Math.max(0, (now - c.lastAssessedAt.getTime()) / MS_PER_DAY)
          : null;
      const weight = computeDecayWeight({
        daysSinceAssessed,
        masteryScore: c.score,
      });
      return {
        conceptId: c.conceptId,
        conceptName: c.concept.name,
        weight,
        masteryScore: c.score,
        daysSinceAssessed,
      };
    })
    // Highest weight first — most decayed concepts surface first.
    .sort((a, b) => b.weight - a.weight)
    .slice(0, count);

  return picks;
}

// ─── Decay model ──────────────────────────────────────────────────

/**
 * Half-life decay weight per plan §5.2.
 *
 * `weight` ∈ [0, 1]:
 *   - 0  → just assessed, fully retained
 *   - 1  → assessed long ago, fully decayed
 *
 * Stronger mastery = longer half-life = slower decay. A concept the
 * student barely passed (mastery 0.5) decays in ~8 days; a concept
 * they truly mastered (mastery 1.0) decays in ~14 days.
 */
export function computeDecayWeight(args: {
  daysSinceAssessed: number | null;
  masteryScore: number;
}): number {
  if (args.daysSinceAssessed === null) {
    // Never assessed — treat as fully decayed (highest priority).
    return 1;
  }
  const halfLifeDays = 2 + 12 * clamp01(args.masteryScore);
  const retention = Math.pow(0.5, args.daysSinceAssessed / halfLifeDays);
  return 1 - retention;
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0.5;
  return Math.min(Math.max(n, 0), 1);
}
