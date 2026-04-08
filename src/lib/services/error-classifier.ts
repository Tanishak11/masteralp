import type { ErrorType } from "@/generated/prisma/enums";

/**
 * Lightweight heuristic error classifier.
 *
 * The proper version of this would use AI to inspect the question, the
 * correct answer, and the student's response to label the misconception.
 * That's expensive (one LLM call per wrong answer) and slow.
 *
 * This module provides a fast first-pass classifier that uses the signals
 * available without AI:
 *   - confidence level
 *   - difficulty
 *   - question type
 *   - whether it's the student's repeated mistake
 *
 * The result feeds per-error practice targeting (#3) and powers the misconception
 * insights surfaced in the new study plan UI.
 *
 * A future pass can replace `classifyErrorHeuristic` with `classifyErrorWithAi`
 * by extending this module — the call site (`recordScoredPracticeResponse`)
 * doesn't need to change.
 */

export interface ClassifyInput {
  isCorrect: boolean;
  confidenceLevel: number; // 1-5
  difficulty: string; // "EASY" | "MEDIUM" | "HARD"
  questionType: string;
  /** How many times the student has gotten this same topic wrong recently */
  recentSameTopicErrors?: number;
}

export interface ClassifyResult {
  errorType: ErrorType;
  errorTag: string;
}

/**
 * Pure heuristic classification — no DB calls. Returns a best-guess label
 * based on the response shape. Returns UNCATEGORISED for correct answers.
 */
export function classifyErrorHeuristic(input: ClassifyInput): ClassifyResult | null {
  if (input.isCorrect) return null;

  const conf = Math.max(1, Math.min(5, input.confidenceLevel));
  const diff = (input.difficulty || "MEDIUM").toUpperCase();
  const recentErrors = input.recentSameTopicErrors ?? 0;

  // High confidence + wrong = either careless slip OR true misconception
  // We distinguish them by repetition: a one-off is careless, a pattern is conceptual.
  if (conf >= 4) {
    if (recentErrors >= 2) {
      return {
        errorType: "CONCEPTUAL",
        errorTag: "repeated high-confidence error — likely a stable misconception",
      };
    }
    return {
      errorType: "CARELESS",
      errorTag: "high confidence + first miss — likely a slip",
    };
  }

  // Low confidence + wrong on EASY = prerequisite gap
  if (conf <= 2 && diff === "EASY") {
    return {
      errorType: "PREREQUISITE",
      errorTag: "missed an easy question with low confidence — foundation gap",
    };
  }

  // Medium confidence + wrong on HARD = procedural (knew the concept, applied it wrong)
  if (conf === 3 && diff === "HARD") {
    return {
      errorType: "PROCEDURAL",
      errorTag: "knew the concept but applied it incorrectly",
    };
  }

  // Calculation-style question + wrong = computational
  if (
    input.questionType === "SHORT_ANSWER" ||
    input.questionType === "NUMERIC"
  ) {
    return {
      errorType: "COMPUTATIONAL",
      errorTag: "arithmetic or algebra error",
    };
  }

  // Default fallback for everything else
  return {
    errorType: "CONCEPTUAL",
    errorTag: "underlying concept needs review",
  };
}
