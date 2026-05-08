export function scoreToLetter(score: number): string {
  if (score >= 93) return "A";
  if (score >= 90) return "A-";
  if (score >= 87) return "B+";
  if (score >= 83) return "B";
  if (score >= 80) return "B-";
  if (score >= 77) return "C+";
  if (score >= 73) return "C";
  if (score >= 70) return "C-";
  if (score >= 67) return "D+";
  if (score >= 63) return "D";
  if (score >= 60) return "D-";
  return "F";
}

export type GradeTone = "success" | "warning" | "destructive";

export function gradeTone(score: number): GradeTone {
  if (score >= 75) return "success";
  if (score >= 55) return "warning";
  return "destructive";
}

export type TargetGrade = "A" | "B" | "C";

export const TARGET_GRADE_FLOOR: Record<TargetGrade, number> = {
  A: 90,
  B: 80,
  C: 70,
};

export const TARGET_GRADE_MASTERY_FLOOR: Record<TargetGrade, number> = {
  A: 0.9,
  B: 0.8,
  C: 0.7,
};

/**
 * Display-safe letter. Returns "—" for cold-start (no data) or any failing
 * score so the journey UI never punishes a new student with a standalone "F".
 */
export function displayLetter(score: number, isColdStart: boolean): string {
  if (isColdStart) return "—";
  if (score < 60) return "—";
  return scoreToLetter(score);
}

export type TrajectoryState = "UNSET" | "ON_PACE" | "TIGHT" | "OFF_PACE";

/**
 * Compares progress (mastered concepts vs. needed for target) against time
 * (days elapsed vs. days to exam). Calm by design — never punitive.
 */
export function computeTrajectoryState(opts: {
  targetGrade: TargetGrade | null;
  conceptsMastered: number;
  conceptsRequiredForTarget: number;
  daysElapsed: number;
  daysToExam: number;
}): TrajectoryState {
  if (!opts.targetGrade) return "UNSET";
  if (opts.conceptsRequiredForTarget <= 0) return "ON_PACE";
  const totalDays = opts.daysElapsed + Math.max(opts.daysToExam, 0);
  if (totalDays <= 0) return "ON_PACE";
  const progressFraction = opts.conceptsMastered / opts.conceptsRequiredForTarget;
  const timeFraction = opts.daysElapsed / totalDays;
  const gap = progressFraction - timeFraction;
  if (gap >= -0.05) return "ON_PACE";
  if (gap >= -0.2) return "TIGHT";
  return "OFF_PACE";
}
