import type { ConfidenceLevel } from "@/generated/prisma/enums";
import {
  CONFIDENCE_WEIGHTS,
  classifySignal,
  type SignalType,
} from "@/lib/types/mastery";

export { classifySignal, CONFIDENCE_WEIGHTS };

export interface ConfidenceSignalSummary {
  totalResponses: number;
  masteryCount: number;
  unstableCount: number;
  misconceptionCount: number;
  knowledgeGapCount: number;
  averageConfidence: number;
}

export function summarizeConfidenceSignals(
  responses: { isCorrect: boolean; confidence: ConfidenceLevel | null }[]
): ConfidenceSignalSummary {
  let masteryCount = 0;
  let unstableCount = 0;
  let misconceptionCount = 0;
  let knowledgeGapCount = 0;
  let confidenceSum = 0;
  let confidenceCount = 0;

  for (const r of responses) {
    const signal = classifySignal(r.isCorrect, r.confidence);
    switch (signal) {
      case "MASTERY":
        masteryCount++;
        break;
      case "UNSTABLE":
        unstableCount++;
        break;
      case "MISCONCEPTION":
        misconceptionCount++;
        break;
      case "KNOWLEDGE_GAP":
        knowledgeGapCount++;
        break;
    }
    if (r.confidence) {
      confidenceSum += CONFIDENCE_WEIGHTS[r.confidence];
      confidenceCount++;
    }
  }

  return {
    totalResponses: responses.length,
    masteryCount,
    unstableCount,
    misconceptionCount,
    knowledgeGapCount,
    averageConfidence:
      confidenceCount > 0 ? confidenceSum / confidenceCount : 0.5,
  };
}

export function getRemediationPriority(signal: SignalType): number {
  switch (signal) {
    case "MISCONCEPTION":
      return 0;
    case "UNSTABLE":
      return 1;
    case "KNOWLEDGE_GAP":
      return 2;
    case "MASTERY":
      return 3;
  }
}
