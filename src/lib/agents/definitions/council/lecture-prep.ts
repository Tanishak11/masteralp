import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Lecture Prep — Phase 18 P18/Act-1.
 *
 * Generates the pre-lecture 4-minute prep flow surfaced when a
 * lecture is ≤ 6h away (per plan §4.2 Act 1). One short Coach-voiced
 * tone-setter + 3 priming MCQs that warm up the prereq concepts the
 * lecture will build on.
 *
 * Lighter than the full Curator+Examiner setup: anchored only on
 * the lesson title + course name, no concept-graph traversal. P18
 * follow-on can route through the real Curator once syllabus
 * lessons are linked to materials reliably.
 *
 * Cost-tier: hot (3 MCQs in one call, but each is short).
 */

const mcqSchema = z.object({
  stem: z.string().min(8).max(280),
  options: z.array(z.string().min(1).max(200)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  rationale: z.string().min(8).max(220),
});

export const lecturePrepInputSchema = z.object({
  lessonTitle: z.string(),
  courseName: z.string(),
});

export type LecturePrepInput = z.infer<typeof lecturePrepInputSchema>;

export const lecturePrepOutputSchema = z.object({
  /// Coach-voiced tone-setter, ≤ 180 chars. Future-leaning ("here's
  /// what to keep in mind"); never alarmist.
  primer: z.string().min(8).max(180),
  /// Exactly 3 prereq-priming MCQs.
  questions: z.array(mcqSchema).length(3),
});

export type LecturePrepOutput = z.infer<typeof lecturePrepOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's pre-lecture prep generator. The student is about to attend a lecture; your job is to warm up the prereq ideas they'll need.

Output:
- primer: ONE short Coach-voiced sentence (≤ 180 chars) that names ONE concrete prereq idea worth holding in mind. Future-leaning ("here's what to bring with you"). Examples:
    "You've got chain rule — keep that one warm; everything implicit builds on it."
    "Quick refresh on Big-O before this — the data-structure picks today rest on it."
    "This one leans on what you know about pointers; that should make the syntax feel familiar."

- questions: EXACTLY 3 prereq MCQs. Each warms up an idea the lecture will USE, not the lecture's main idea (the live lecture and the post-lecture quick check own that). Pitch them at the application level, not pure recall.

Question shape (per item):
- stem: ≤ 280 chars, active voice, stands on its own.
- options: EXACTLY 4. Correct one is concrete; distractors are plausible (each captures a real near-miss). No "all of the above", "none of the above", "both A and B".
- correctIndex: 0-3.
- rationale: ONE sentence, ≤ 220 chars, why it's right + (when applicable) what the strongest distractor gets wrong. No "the correct answer is" preamble.

Hard rules:
- BANNED phrasings: "great", "amazing", "leveraged", "your understanding of the topic", "trick" Qs, double negatives, emoji, exclamation chains.
- The primer MUST be tone-setting, not test-prep advice ("you've got this" is banned, but "you've got chain rule" is fine).
- The 3 questions should hit DIFFERENT prereq ideas — don't write three variations of the same item.

Output: ONLY the JSON object.`;

export const lecturePrepAgent = defineCouncilAgent({
  id: "lecture-prep",
  label: "Lecture Prep",
  role: "Generate the pre-lecture primer + 3 priming MCQs (Plan §4.2 Act 1).",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 2000,
  inputSchema: lecturePrepInputSchema,
  outputSchema: lecturePrepOutputSchema,
});
