import type { ConfidenceLevel, MasteryLevel } from "@/generated/prisma/enums";

export interface TagPerformance {
  id: string;
  name: string;
  correct: number;
  total: number;
  percentage: number;
}

export interface MasterySnapshot {
  date: string;
  score: number;
  level: MasteryLevel;
  hasMisconceptions: boolean;
  /** FSRS memory stability in hours. Higher = longer until forgotten. */
  stability?: number;
  /** Estimated retention at snapshot time (0-1). */
  retention?: number;
}

export interface MasteryScore {
  score: number;
  level: MasteryLevel;
  hasMisconceptions: boolean;
  isUnstable: boolean;
  misconceptionCount: number;
}

export interface ConceptResponse {
  isCorrect: boolean;
  confidence: ConfidenceLevel | null;
  answeredAt: Date;
}

export const CONFIDENCE_WEIGHTS: Record<ConfidenceLevel, number> = {
  VERY_LOW: 0.1,
  LOW: 0.25,
  MEDIUM: 0.5,
  HIGH: 0.75,
  VERY_HIGH: 1.0,
};

export const CONFIDENCE_NUMERIC: Record<ConfidenceLevel, number> = {
  VERY_LOW: 1,
  LOW: 2,
  MEDIUM: 3,
  HIGH: 4,
  VERY_HIGH: 5,
};

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  VERY_LOW: "Guessing",
  LOW: "Not very sure",
  MEDIUM: "Somewhat sure",
  HIGH: "Confident",
  VERY_HIGH: "Very confident",
};

export const CONFIDENCE_FROM_NUMERIC: Record<number, ConfidenceLevel> = {
  1: "VERY_LOW",
  2: "LOW",
  3: "MEDIUM",
  4: "HIGH",
  5: "VERY_HIGH",
};

export type SignalType =
  | "MASTERY"
  | "UNSTABLE"
  | "MISCONCEPTION"
  | "KNOWLEDGE_GAP";

export function classifySignal(
  isCorrect: boolean,
  confidence: ConfidenceLevel | null
): SignalType {
  const weight = confidence ? CONFIDENCE_WEIGHTS[confidence] : 0.5;
  if (isCorrect && weight >= 0.75) return "MASTERY";
  if (isCorrect && weight < 0.75) return "UNSTABLE";
  if (!isCorrect && weight >= 0.75) return "MISCONCEPTION";
  return "KNOWLEDGE_GAP";
}

export function masteryLevelFromScore(score: number): MasteryLevel {
  if (score <= 0) return "NOT_STARTED";
  if (score < 15) return "MISCONCEPTION";
  if (score < 35) return "BEGINNING";
  if (score < 56) return "DEVELOPING";
  if (score < 80) return "PROFICIENT";
  return "MASTERED";
}

export type TopicMasteryStateType =
  | "NOT_STARTED"
  | "LEARNING"
  | "UNSTABLE"
  | "STRONG"
  | "MASTERED";

export type ReadinessLabel =
  | "NOT_READY"
  | "BUILDING"
  | "IMPROVING"
  | "NEARLY_READY"
  | "RETAKE_READY";

export function readinessLabelFromScore(score: number): ReadinessLabel {
  if (score >= 85) return "RETAKE_READY";
  if (score >= 70) return "NEARLY_READY";
  if (score >= 50) return "IMPROVING";
  if (score >= 25) return "BUILDING";
  return "NOT_READY";
}

export function topicMasteryStateFromMetrics(
  accuracy: number,
  calibration: number,
  practiceCount: number,
  improvementTrend: number
): TopicMasteryStateType {
  if (practiceCount === 0) return "NOT_STARTED";
  if (accuracy >= 85 && calibration >= 0.7) return "MASTERED";
  if (accuracy >= 70 && calibration >= 0.5) return "STRONG";
  if (accuracy >= 40 || (improvementTrend > 0 && practiceCount >= 3))
    return "UNSTABLE";
  return "LEARNING";
}

export function parseTagPerformance(json: unknown): TagPerformance[] {
  if (!Array.isArray(json)) return [];
  return json as TagPerformance[];
}
