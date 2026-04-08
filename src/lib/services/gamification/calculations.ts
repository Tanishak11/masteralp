import {
  DEFAULT_SCORING,
  type ScoringConfig,
} from "@/lib/types/gamification";

// ── Confidence-Based Scoring Engine ──
//
// Pure functions extracted from gamification-scoring.ts so they can be unit
// tested without pulling in the DB / event-bus side-effect modules.

export function calculatePoints(
  isCorrect: boolean,
  confidenceLevel: number,
  difficulty: string = "MEDIUM",
  config: ScoringConfig = DEFAULT_SCORING
): number {
  const clampedConfidence = Math.max(1, Math.min(5, confidenceLevel));
  const basePoints = isCorrect
    ? config.correct[clampedConfidence]
    : config.wrong[clampedConfidence];
  const multiplier =
    config.difficultyMultiplier[difficulty] ??
    config.difficultyMultiplier["MEDIUM"];
  return Math.round(basePoints * multiplier);
}

export function isWellCalibrated(
  isCorrect: boolean,
  confidenceLevel: number
): boolean {
  if (isCorrect && confidenceLevel >= 4) return true;
  if (isCorrect && confidenceLevel === 3) return true;
  if (!isCorrect && confidenceLevel <= 2) return true;
  return false;
}

export function isOverconfident(
  isCorrect: boolean,
  confidenceLevel: number
): boolean {
  return !isCorrect && confidenceLevel >= 4;
}

export function isUnderconfident(
  isCorrect: boolean,
  confidenceLevel: number
): boolean {
  return isCorrect && confidenceLevel <= 2;
}
