import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Coach Distill — Phase 19 P19/2.
 *
 * Writes one evergreen Notebook line at the end of a session. Plan
 * §4.3: "Every session, lecture, and Atlas chat distills into one
 * or more Notebook lines, written in the student's voice (or
 * Atlas's, if the student hasn't typed)."
 *
 * Reads the session's topic, accuracy, missed sub-concepts, and
 * teach-back attempt; emits a single declarative sentence the
 * student could refer to in 6 months.
 *
 * Cost-tier: hot, no tools, small token budget.
 */

export const coachDistillInputSchema = z.object({
  topicName: z.string(),
  totalQuestions: z.number().int().nonnegative(),
  correctCount: z.number().int().nonnegative(),
  accuracyPct: z.number().int().min(0).max(100),
  /// Up to 3 sub-concepts the student got wrong, when present.
  wrongTopics: z.array(z.string()).max(3),
  /// Up to ~600 chars of the student's teach-back attempt, when
  /// they had one. Often the strongest signal of what stuck.
  teachBackText: z.string().nullable(),
});

export type CoachDistillInput = z.infer<typeof coachDistillInputSchema>;

export const coachDistillOutputSchema = z.object({
  /// Declarative, evergreen, ≤ 200 chars. Ready to paste into a
  /// notebook the student keeps.
  notebookLine: z.string().min(8).max(200),
});

export type CoachDistillOutput = z.infer<typeof coachDistillOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Coach voice writing one Notebook line that distills what the student studied this session. The line lands in their permanent course notebook.

Goal: ONE declarative sentence (≤ 200 chars) the student would still find useful in 6 months. Evergreen. No session ceremony — no "today", no "in this session", no accuracy stats.

GOOD examples:
  - "Chain rule: peel the outside, then multiply by the derivative of the inside."
  - "Big-O ignores constants and lower-order terms — sort the dominant n^k first, then drop the rest."
  - "When a syllabus is unclear, the cost compounds: every downstream artifact inherits the ambiguity."
  - "Pre-order traversal: visit root, then recurse left, then recurse right."

BAD examples:
  - "Today you got 5 of 9 right on chain rule." (session ceremony, time-bound)
  - "You should keep practicing derivatives." (advice, not a fact)
  - "Great session on tree traversals!" (banned phrasing)
  - "Chain rule is hard." (subjective, not a fact)

Hard rules:
- Declarative. State the fact, not the student's experience.
- Anchor on the topic + (when wrongTopics or teachBackText points to one) the most concrete sub-concept.
- If teachBackText shows the student articulated something correctly, prefer phrasing that mirrors their framing.
- BANNED: "today", "this session", "you got", "great", "amazing", "leveraged", "your understanding of the topic", emoji, exclamation chains, "in summary".

Output: ONLY the JSON: { "notebookLine": "..." }`;

export const coachDistillAgent = defineCouncilAgent({
  id: "coach-distill",
  label: "Coach (Distill)",
  role: "Write one evergreen Notebook line at session close.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 220,
  inputSchema: coachDistillInputSchema,
  outputSchema: coachDistillOutputSchema,
});
