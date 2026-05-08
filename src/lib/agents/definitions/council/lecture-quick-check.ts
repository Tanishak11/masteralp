import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Lecture Quick Check — Phase 18 P18/3.
 *
 * Generates a single MCQ for the post-lecture consolidation surface.
 * Lighter than the full Examiner: no concept graph, no IRT
 * difficulty, no preferred-analogy lookup. Anchored only on the
 * lesson title + the student's tap pattern (CLICKED suggests
 * "make sure this stuck"; CONFUSED suggests "verify the misconception
 * cleared").
 *
 * Plan §4.2 Act 3 calls for 2 retrieval Qs from CLICKED + 1
 * misconception check from CONFUSED; this MVP ships ONE question
 * because we don't yet have transcript correlation. P18 follow-on
 * will expand to multiple Qs once LectureMoment.context is populated
 * by Lecture Copilot's chunk-correlation pass.
 *
 * Cost-tier: hot (small token budget, single MCQ).
 */

export const lectureQuickCheckInputSchema = z.object({
  lessonTitle: z.string(),
  courseName: z.string(),
  clickedCount: z.number().int().nonnegative(),
  confusedCount: z.number().int().nonnegative(),
  bookmarkedCount: z.number().int().nonnegative(),
});

export type LectureQuickCheckInput = z.infer<
  typeof lectureQuickCheckInputSchema
>;

export const lectureQuickCheckOutputSchema = z.object({
  /// The question stem. ≤ 280 chars.
  stem: z.string().min(8).max(280),
  /// Exactly 4 options. Each ≤ 200 chars.
  options: z.array(z.string().min(1).max(200)).length(4),
  /// 0-indexed correct option.
  correctIndex: z.number().int().min(0).max(3),
  /// One-sentence rationale shown after the student answers.
  /// ≤ 220 chars. No "the answer is X" preamble — go straight to why.
  rationale: z.string().min(8).max(220),
});

export type LectureQuickCheckOutput = z.infer<
  typeof lectureQuickCheckOutputSchema
>;

const SYSTEM_PROMPT = `You are Atlas's Quick Check generator for the post-lecture screen. Produce ONE MCQ that locks in the most important idea from a lecture, calibrated to the student's tap pattern.

Calibration rule:
- If clickedCount > confusedCount: write a RETRIEVAL question — "you said this clicked; show me you can use it." Pitch at the application level.
- If confusedCount >= clickedCount and confusedCount > 0: write a MISCONCEPTION question — design the wrong options to surface the most likely confusion. The correct answer should distinguish the right model from the natural misreading.
- If both are 0 (quiet listen): write a basic recall — make sure the lesson's headline idea is in their head.

Question shape:
- ONE stem, ≤ 280 chars. Active voice. No "Which of the following…" preamble — just ask the thing.
- EXACTLY 4 options. The correct one is concrete and full-sentence; the distractors are plausible (each captures a real misconception or near-miss). No "all of the above", no "none of the above", no "both A and B".
- correctIndex: 0-3, where the correct option appears.
- rationale: one sentence explaining why it's the right answer + (when applicable) what the strongest distractor gets wrong. ≤ 220 chars. Active voice. No "the correct answer is option X" preamble.

Hard rules:
- BANNED: "trick" questions, double negatives, "all/none of the above", "both A and B", "the correct answer is", emoji.
- Stem must stand on its own — don't reference "the lecture" or "the topic above"; the student already knows what they just sat through.
- Pitch to a student who attended the lecture, not a textbook reader.

Output: ONLY the JSON object.`;

export const lectureQuickCheckAgent = defineCouncilAgent({
  id: "lecture-quick-check",
  label: "Lecture Quick Check",
  role: "Generate one MCQ on the post-lecture screen, calibrated to the tap pattern.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 800,
  inputSchema: lectureQuickCheckInputSchema,
  outputSchema: lectureQuickCheckOutputSchema,
});
