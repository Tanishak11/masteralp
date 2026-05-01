/**
 * Phase 13 — post-grading errorType classifier.
 *
 * Reads `AttemptResponse` rows where `isCorrect = false AND errorType
 * IS NULL AND errorAnalyzedAt IS NULL` and asks a small LLM to map the
 * student's wrong answer + the AI grader's feedback into one of the
 * existing `ErrorType` enum values. Cheap (~$0.0001/row at gpt-4o-mini)
 * and runs hourly via a cron.
 *
 * Output is two fields:
 *   - errorType ∈ ErrorType enum
 *   - errorTag  short noun phrase ("sign error", "off-by-one", "confused
 *                 stack depth with time complexity")
 *
 * The Class Brain heatmap consumes the (conceptId, errorType, errorTag)
 * frequency rollup as a secondary signal alongside AgentMemory
 * MISCONCEPTION embeddings.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import type { ErrorType } from "@/generated/prisma/client";

const MAX_ROWS_PER_RUN = 500;
const VALID_ERROR_TYPES: readonly ErrorType[] = [
  "CONCEPTUAL",
  "PROCEDURAL",
  "COMPUTATIONAL",
  "CARELESS",
  "TERMINOLOGY",
  "PREREQUISITE",
  "UNCATEGORISED",
] as const;

export interface ClassifyArgs {
  questionPrompt: string;
  expectedAnswer: string | null;
  studentAnswer: string;
  gradingFeedback: string | null;
  isCorrect: boolean;
  confidence: string | null;
}

export interface ClassifyResult {
  errorType: ErrorType;
  errorTag: string;
}

const SYSTEM_PROMPT = `You classify student errors. Given a question, the expected answer, the student's answer, and the AI grader's brief feedback, choose ONE error type from this enum:

CONCEPTUAL    — misunderstands the underlying idea (e.g. confuses two concepts)
PROCEDURAL    — knows the concept but applies the wrong procedure / steps
COMPUTATIONAL — right approach, arithmetic or algebra slip
CARELESS      — high-confidence simple mistake (typo, off-by-one in copy)
TERMINOLOGY   — confused about what a specific term means
PREREQUISITE  — missing a foundational concept the question depends on
UNCATEGORISED — none of the above fit cleanly

Also produce a short noun phrase (≤40 chars) describing the *specific* mistake. Examples: "sign error in derivative", "off-by-one in loop bound", "confused stack depth with time complexity".

Output ONLY this JSON, no prose: {"errorType": "<ENUM>", "errorTag": "<short phrase>"}`;

export async function classifyErrorType(
  args: ClassifyArgs,
): Promise<ClassifyResult> {
  // Skip when we have no signal — happens for fully-empty submissions.
  if (!args.studentAnswer.trim()) {
    return { errorType: "CARELESS", errorTag: "no answer submitted" };
  }

  const ai = getAIProvider();
  try {
    const raw = await ai.generateText({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            `Question: ${args.questionPrompt}`,
            args.expectedAnswer ? `Expected answer: ${args.expectedAnswer}` : null,
            `Student answer: ${args.studentAnswer}`,
            args.gradingFeedback ? `Grader feedback: ${args.gradingFeedback}` : null,
            args.confidence ? `Student confidence: ${args.confidence}` : null,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
      maxTokens: 200,
      temperature: 0.1,
      json: true,
    });
    if (!raw) return { errorType: "UNCATEGORISED", errorTag: "classifier returned empty" };

    const parsed = JSON.parse(raw) as { errorType?: string; errorTag?: string };
    const upper = (parsed.errorType ?? "").toUpperCase();
    const errorType: ErrorType = (VALID_ERROR_TYPES as readonly string[]).includes(upper)
      ? (upper as ErrorType)
      : "UNCATEGORISED";
    const errorTag =
      typeof parsed.errorTag === "string" ? parsed.errorTag.slice(0, 80) : "";
    return { errorType, errorTag };
  } catch (err) {
    logger.warn("classifyErrorType failed", {
      err: err instanceof Error ? err.message : String(err),
    });
    return { errorType: "UNCATEGORISED", errorTag: "classifier unavailable" };
  }
}

/**
 * Cron entry — picks up to `MAX_ROWS_PER_RUN` unclassified incorrect
 * responses, classifies each, persists `errorType + errorTag +
 * errorAnalyzedAt`, and emits one `LearningEventType.ERROR_TYPE_CLASSIFIED`
 * event per row. Returns a summary for the cron caller.
 */
export async function runErrorTypeClassifier(): Promise<{
  attempted: number;
  succeeded: number;
  skipped: number;
}> {
  const rows = await db.attemptResponse.findMany({
    where: {
      isCorrect: false,
      errorType: null,
      errorAnalyzedAt: null,
    },
    include: {
      question: { select: { prompt: true, answerKey: true } },
      attempt: { select: { studentId: true, assessment: { select: { courseId: true } } } },
    },
    take: MAX_ROWS_PER_RUN,
    orderBy: { id: "asc" },
  });

  let succeeded = 0;
  let skipped = 0;

  for (const row of rows) {
    const studentAnswer =
      typeof row.answer === "string"
        ? row.answer
        : row.answer != null
          ? JSON.stringify(row.answer).slice(0, 4000)
          : "";

    if (!studentAnswer.trim()) {
      skipped++;
      // Still mark analyzed so we don't keep retrying empty rows.
      await db.attemptResponse.update({
        where: { id: row.id },
        data: {
          errorType: "CARELESS",
          errorTag: "no answer",
          errorAnalyzedAt: new Date(),
        },
      });
      continue;
    }

    const expectedAnswer =
      row.question.answerKey && typeof row.question.answerKey === "object"
        ? JSON.stringify(row.question.answerKey).slice(0, 1000)
        : null;

    const result = await classifyErrorType({
      questionPrompt: row.question.prompt,
      expectedAnswer,
      studentAnswer,
      gradingFeedback: row.aiExplanation,
      isCorrect: false,
      confidence: row.confidence ?? null,
    });

    try {
      await db.attemptResponse.update({
        where: { id: row.id },
        data: {
          errorType: result.errorType,
          errorTag: result.errorTag || null,
          errorAnalyzedAt: new Date(),
        },
      });
      await db.learningEvent.create({
        data: {
          type: "ERROR_TYPE_CLASSIFIED",
          userId: row.attempt.studentId,
          courseId: row.attempt.assessment.courseId,
          payload: {
            attemptResponseId: row.id,
            errorType: result.errorType,
            errorTag: result.errorTag,
          } as unknown as object,
        },
      });
      succeeded++;
    } catch (err) {
      logger.warn("error-type-classify persist failed", {
        responseId: row.id,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { attempted: rows.length, succeeded, skipped };
}
