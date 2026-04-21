import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { getAIProvider } from "@/lib/ai/provider";
import { prepareImageForAI } from "./image-convert";
import {
  buildVisionGradingPrompt,
  parseVisionGradingJson,
} from "./prompts/vision-grading-prompts";
import { hasPhoto, mergeLongAnswer } from "@/lib/types/attempt-response";

// ── Vision grading of handwritten-answer photos ─────────────────────────
//
// Called from the submit route's after() block once the student has
// submitted an attempt. For each long-answer response with a photo
// attached, fetch the image, run Claude/GPT/Gemini vision with the
// question rubric, parse the structured JSON, and write:
//   • AttemptResponse.aiScore            (out of question.points)
//   • AttemptResponse.aiScoreConfidence  (0..1)
//   • AttemptResponse.aiExplanation      (JSON with rationale + rubric checklist)
//   • AttemptResponse.answer.photoTranscript (readable OCR for the grading UI)
//
// Runs sequentially per response (grading is cheap in latency terms vs the
// 5-10s per image vision call, and sequential keeps rate limits sane for
// classrooms of 30+ students submitting at once).

export async function gradeHandwrittenResponses(attemptId: string): Promise<void> {
  const responses = await db.attemptResponse.findMany({
    where: { attemptId },
    include: {
      question: {
        select: {
          id: true,
          prompt: true,
          points: true,
          rubric: true,
          baselineAnswer: true,
          type: true,
        },
      },
    },
  });

  let didGradeAny = false;
  for (const resp of responses) {
    if (!hasPhoto(resp.answer)) continue;
    if (resp.question.type !== "LONG_ANSWER" && resp.question.type !== "SHORT_ANSWER") {
      continue;
    }

    try {
      const scored = await gradeOneResponse(resp);
      if (scored) didGradeAny = true;
    } catch (err) {
      logger.error("Vision grading failed for response", {
        attemptId,
        responseId: resp.id,
        error: err instanceof Error ? err.message : String(err),
      });
      // Leave aiScore null so the professor UI shows "AI could not grade"
      // and falls through to manual grading.
    }
  }

  // If any photo was scored, recompute the attempt's totalScore /
  // maxPossible / percentage so the student and professor gradebook
  // reflect the vision-grading output. Skip if we didn't change anything
  // (saves a DB round-trip on attempts with no photos).
  if (didGradeAny) {
    await recomputeAttemptTotals(attemptId);
  }
}

async function recomputeAttemptTotals(attemptId: string): Promise<void> {
  const rows = await db.attemptResponse.findMany({
    where: { attemptId },
    select: {
      awardedPoints: true,
      question: { select: { points: true } },
    },
  });
  const totalScore = rows.reduce((s, r) => s + (r.awardedPoints ?? 0), 0);
  const maxPossible = rows.reduce((s, r) => s + (r.question.points ?? 0), 0);
  const percentage = maxPossible > 0 ? (totalScore / maxPossible) * 100 : 0;
  await db.assessmentAttempt.update({
    where: { id: attemptId },
    data: { totalScore, maxPossible, percentage },
  });
}

type ResponseWithQuestion = Awaited<ReturnType<typeof db.attemptResponse.findMany>>[number] & {
  question: {
    id: string;
    prompt: string;
    points: number;
    rubric: string | null;
    baselineAnswer: string | null;
    type: string;
  };
};

async function gradeOneResponse(resp: ResponseWithQuestion): Promise<boolean> {
  if (!hasPhoto(resp.answer)) return false;

  const { photoStoragePath, photoMimeType = "image/jpeg", text } = resp.answer as {
    photoStoragePath: string;
    photoMimeType?: string;
    text?: string;
  };

  // 1. Pull the image bytes from storage.
  const storage = getStorage();
  const bytes = await storage.read(photoStoragePath);

  // 2. Convert HEIC → JPEG if needed; base64-encode for AI payload.
  const prepared = await prepareImageForAI(photoMimeType, bytes);

  // 3. Build the grading prompt from the question + rubric.
  const { system, user } = buildVisionGradingPrompt({
    questionPrompt: resp.question.prompt,
    rubric: resp.question.rubric,
    maxPoints: resp.question.points,
    baselineAnswer: resp.question.baselineAnswer,
    typedText: typeof text === "string" && text.trim() ? text : null,
  });

  // 4. Call the active AI provider with vision payload.
  const provider = getAIProvider();
  const raw = await provider.generateText({
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    images: [{ mimeType: prepared.mimeType, base64Data: prepared.base64Data }],
    maxTokens: 1500,
    temperature: 0.2,
    json: true,
  });

  if (!raw) {
    logger.warn("Vision grader returned empty response", {
      responseId: resp.id,
    });
    return false;
  }

  // 5. Parse structured JSON result.
  const parsed = parseVisionGradingJson(raw);
  if (!parsed) {
    logger.warn("Vision grader response did not parse", {
      responseId: resp.id,
      rawPreview: raw.slice(0, 200),
    });
    return false;
  }

  // 6. Clamp score to valid range and persist.
  const clamped =
    parsed.score == null
      ? null
      : Math.max(0, Math.min(resp.question.points, Math.round(parsed.score)));

  const updatedAnswer = mergeLongAnswer(resp.answer, {
    photoTranscript: parsed.transcript,
  });

  // Apply aiScore AND awardedPoints in the same write — unless the
  // professor already manually overrode this response (in which case
  // we respect the override and only refresh aiScore + transcript).
  const applyAsAward = !resp.manualOverride && clamped != null;

  await db.attemptResponse.update({
    where: { id: resp.id },
    data: {
      answer: updatedAnswer,
      aiScore: clamped,
      aiScoreConfidence: parsed.confidence,
      aiExplanation: JSON.stringify({
        rationale: parsed.rationale,
        rubricChecklist: parsed.rubricChecklist,
        illegible: parsed.illegible,
      }),
      ...(applyAsAward
        ? {
            awardedPoints: clamped,
            isCorrect: clamped >= resp.question.points * 0.7,
          }
        : {}),
    },
  });

  logger.info("Vision graded handwritten response", {
    responseId: resp.id,
    score: clamped,
    maxPoints: resp.question.points,
    confidence: parsed.confidence,
    illegible: parsed.illegible,
    appliedAsAward: applyAsAward,
  });

  return applyAsAward;
}
