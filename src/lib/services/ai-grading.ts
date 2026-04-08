import { db } from "@/lib/db";
import { getAIProvider } from "@/lib/ai/provider";
import { logger } from "@/lib/logger";

interface GradingResult {
  score: number;
  maxPoints: number;
  explanation: string;
  confidence: number;
}

/**
 * AI-assisted grading for long-answer / essay questions.
 * Returns a suggested score with explanation. Professors can override.
 */
export async function gradeOpenResponse(params: {
  responseId: string;
  studentAnswer: string;
  questionPrompt: string;
  rubric: string | null;
  baselineAnswer: string | null;
  maxPoints: number;
}): Promise<GradingResult> {
  const { studentAnswer, questionPrompt, rubric, baselineAnswer, maxPoints } =
    params;

  if (!studentAnswer.trim()) {
    return {
      score: 0,
      maxPoints,
      explanation: "No answer provided.",
      confidence: 1.0,
    };
  }

  try {
    const ai = getAIProvider();

    const context = {
      conceptName: questionPrompt,
      percentage: 0,
      isCorrect: false,
      confidence: "MEDIUM",
      questionPrompt,
    };

    const promptParts = [
      `Grade the following student response on a scale of 0 to ${maxPoints}.`,
      `\nQuestion: ${questionPrompt}`,
    ];

    if (rubric) {
      promptParts.push(`\nRubric: ${rubric}`);
    }
    if (baselineAnswer) {
      promptParts.push(`\nExpected answer: ${baselineAnswer}`);
    }
    promptParts.push(`\nStudent response: ${studentAnswer}`);
    promptParts.push(
      `\nProvide a score (0-${maxPoints}) and brief explanation.`
    );

    const explanation = await ai.generateExplanation({
      ...context,
      questionPrompt: promptParts.join("\n"),
    });

    const scoreMatch = explanation.match(/(\d+)\s*(?:\/\s*\d+|points?|pts?)/i);
    const score = scoreMatch
      ? Math.min(parseInt(scoreMatch[1], 10), maxPoints)
      : Math.round(maxPoints * 0.5);

    await db.attemptResponse.update({
      where: { id: params.responseId },
      data: {
        aiScore: score,
        aiScoreConfidence: 0.7,
        aiExplanation: explanation,
      },
    });

    logger.info("AI grading completed", {
      responseId: params.responseId,
      score,
      maxPoints,
    });

    return {
      score,
      maxPoints,
      explanation,
      confidence: 0.7,
    };
  } catch (err) {
    logger.error("AI grading failed", {
      responseId: params.responseId,
      error: String(err),
    });

    const heuristicScore = estimateScore(studentAnswer, baselineAnswer, maxPoints);

    return {
      score: heuristicScore,
      maxPoints,
      explanation:
        "AI grading unavailable. Score estimated based on response length and keyword overlap.",
      confidence: 0.3,
    };
  }
}

function estimateScore(
  studentAnswer: string,
  baselineAnswer: string | null,
  maxPoints: number
): number {
  const words = studentAnswer.trim().split(/\s+/).length;

  if (words < 5) return Math.round(maxPoints * 0.1);
  if (words < 20) return Math.round(maxPoints * 0.3);

  if (!baselineAnswer) return Math.round(maxPoints * 0.5);

  const baselineWords = new Set(
    baselineAnswer.toLowerCase().split(/\s+/).filter((w) => w.length > 3)
  );
  const studentWords = studentAnswer
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3);

  const overlap = studentWords.filter((w) => baselineWords.has(w)).length;
  const ratio = baselineWords.size > 0 ? overlap / baselineWords.size : 0;

  return Math.round(maxPoints * Math.min(0.9, 0.3 + ratio * 0.6));
}
