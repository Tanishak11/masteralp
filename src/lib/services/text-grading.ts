// ───────────────────────────────────────────────────────────────────────────
//  text-grading.ts
//
//  Shared text-answer grading logic used by both the adaptive session engine
//  and the practice test grading route. Three-tier approach:
//    1. Exact match (fast path)
//    2. AI grading with 0-10 scale (primary)
//    3. Keyword-overlap heuristic (fallback if AI unavailable)
// ───────────────────────────────────────────────────────────────────────────

import { getAIProvider } from "@/lib/ai/provider";
import { logger } from "@/lib/logger";

export interface TextGradeResult {
  score: number; // 0.0 – 1.0
  feedback: string;
}

/**
 * Grade a student's text answer against an expected answer using AI,
 * with exact-match fast path and keyword-overlap heuristic fallback.
 */
export async function gradeTextAnswer(
  questionText: string,
  correctAnswer: string,
  studentAnswer: string,
): Promise<TextGradeResult> {
  // Quick exact-match shortcut
  if (studentAnswer.trim().toLowerCase() === correctAnswer.trim().toLowerCase()) {
    return { score: 1.0, feedback: "Perfect match." };
  }

  // Empty answer
  if (!studentAnswer.trim()) {
    return { score: 0, feedback: "No answer provided." };
  }

  try {
    const ai = getAIProvider();
    const raw = await ai.generateText({
      messages: [
        {
          role: "system",
          content: `You grade student answers. Return ONLY valid JSON: {"score": <number 0-10>, "feedback": "<1-2 sentences>"}
Score guide:
- 10: Perfect or equivalent answer
- 7-9: Correct core idea with minor omissions or wording differences
- 4-6: Partially correct — shows some understanding but missing key elements
- 1-3: Mostly wrong but shows minimal relevant knowledge
- 0: Completely wrong or irrelevant
Be fair — synonyms and rephrasings of the correct answer should score high.`,
        },
        {
          role: "user",
          content: `Question: ${questionText}\nExpected answer: ${correctAnswer}\nStudent answer: ${studentAnswer}`,
        },
      ],
      maxTokens: 150,
      temperature: 0.1,
      json: true,
    });

    if (raw) {
      const parsed = JSON.parse(raw);
      const rawScore = typeof parsed.score === "number" ? parsed.score : 5;
      const score = Math.max(0, Math.min(1, rawScore / 10));
      const feedback = typeof parsed.feedback === "string" ? parsed.feedback : "";
      return { score, feedback };
    }
  } catch (err) {
    logger.warn("AI text grading failed, using heuristic fallback", { error: String(err) });
  }

  // Heuristic fallback: keyword overlap
  return heuristicGrade(correctAnswer, studentAnswer);
}

/** Keyword-overlap heuristic when AI is unavailable. */
function heuristicGrade(correctAnswer: string, studentAnswer: string): TextGradeResult {
  const normalize = (s: string) =>
    s.toLowerCase().split(/\s+/).filter((w) => w.length > 2);

  const expectedWords = new Set(normalize(correctAnswer));
  const studentWords = normalize(studentAnswer);

  if (expectedWords.size === 0) {
    return { score: 0.5, feedback: "Could not evaluate automatically." };
  }

  const overlap = studentWords.filter((w) => expectedWords.has(w)).length;
  const ratio = overlap / expectedWords.size;
  const score = Math.min(1, ratio * 1.2);

  let feedback: string;
  if (score >= 0.8) feedback = "Your answer covers the key concepts.";
  else if (score >= 0.5) feedback = "Your answer partially covers the expected concepts.";
  else if (score > 0) feedback = "Your answer touches on some relevant ideas but is missing key elements.";
  else feedback = "Your answer doesn't match the expected concepts.";

  return { score: Math.round(score * 100) / 100, feedback };
}
