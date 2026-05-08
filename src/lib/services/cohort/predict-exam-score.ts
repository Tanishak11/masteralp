/**
 * Phase 13 — predict a student's expected score on an upcoming
 * Assessment from their `KnowledgeState[]` and the assessment's IRT-
 * calibrated questions.
 *
 * Per question:
 *   1. Take the student's avg pKnown across the question's tagged
 *      concepts (fall back to a neutral 0.5 if no overlap).
 *   2. Convert to ability θ via `pKnownToTheta()` (Phase 9 bridge).
 *   3. Use the question's `irtDifficulty/irtDiscrimination` if
 *      calibrated; else fall back to canned priors keyed off
 *      `DifficultyLevel`.
 *   4. `prob_correct = 2pl(θ, a, b)`.
 *   5. expected points = prob_correct × question.points.
 * Sum to a 0..1 score.
 *
 * This is a coarse model — it ignores partial credit, time pressure,
 * and inter-question correlation — but it's good enough for the
 * cohort-level distribution Class Brain shows. We tighten it once we
 * have observed-vs-predicted residuals after a real exam.
 */

import {
  IRT_DEFAULTS_BY_DIFFICULTY,
  prob2pl,
  pKnownToTheta,
} from "@/lib/services/irt";
import type { DifficultyLevel } from "@/generated/prisma/client";

export interface QuestionForPrediction {
  id: string;
  points: number;
  difficulty: DifficultyLevel;
  conceptIds: string[];
  irtDifficulty: number | null;
  irtDiscrimination: number | null;
}

export interface KnowledgeStateLite {
  conceptId: string;
  pKnown: number;
}

export function predictAssessmentScore(args: {
  questions: QuestionForPrediction[];
  knowledgeStates: KnowledgeStateLite[];
}): { expectedScore: number; expectedPoints: number; maxPoints: number } {
  const pKnownByConcept = new Map<string, number>();
  for (const ks of args.knowledgeStates) {
    pKnownByConcept.set(ks.conceptId, ks.pKnown);
  }

  let expectedPoints = 0;
  let maxPoints = 0;

  for (const q of args.questions) {
    maxPoints += q.points;

    // pKnown estimate for this question. Average across tagged concepts;
    // 0.5 if we have no signal at all (matches a neutral prior).
    let pKnownSum = 0;
    let pKnownN = 0;
    for (const cid of q.conceptIds) {
      const v = pKnownByConcept.get(cid);
      if (typeof v === "number") {
        pKnownSum += v;
        pKnownN++;
      }
    }
    const pKnown = pKnownN > 0 ? pKnownSum / pKnownN : 0.5;
    const theta = pKnownToTheta(pKnown);

    let a = q.irtDiscrimination ?? null;
    let b = q.irtDifficulty ?? null;
    if (a === null || b === null) {
      const prior = IRT_DEFAULTS_BY_DIFFICULTY[q.difficulty];
      a = prior.a;
      b = prior.b;
    }

    const probCorrect = prob2pl(theta, a, b);
    expectedPoints += probCorrect * q.points;
  }

  const expectedScore = maxPoints > 0 ? expectedPoints / maxPoints : 0;
  return { expectedScore, expectedPoints, maxPoints };
}

/**
 * Bin per-student expected scores into 10 percentage buckets [0..10),
 * [10..20), …, [90..100]. Returns counts + cohort summary stats.
 */
export function binScoreDistribution(
  expectedScores: number[],
): {
  bins: { lower: number; upper: number; count: number }[];
  mean: number;
  stdev: number;
} {
  const bins: { lower: number; upper: number; count: number }[] = [];
  for (let i = 0; i < 10; i++) {
    bins.push({ lower: i * 10, upper: (i + 1) * 10, count: 0 });
  }
  for (const score of expectedScores) {
    const pct = score * 100;
    const idx = Math.min(9, Math.max(0, Math.floor(pct / 10)));
    bins[idx].count++;
  }
  const n = expectedScores.length;
  if (n === 0) return { bins, mean: 0, stdev: 0 };
  const mean = expectedScores.reduce((acc, x) => acc + x, 0) / n;
  const variance =
    expectedScores.reduce((acc, x) => acc + (x - mean) ** 2, 0) / n;
  return { bins, mean, stdev: Math.sqrt(variance) };
}
