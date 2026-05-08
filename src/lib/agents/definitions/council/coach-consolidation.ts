import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Coach Consolidation — Phase 18 P18/2.
 *
 * Writes the post-lecture recap on `/student/lecture/[id]/consolidation`.
 * Reads the LectureMoment counts the student logged during class
 * (CONFUSED / CLICKED / BOOKMARKED) and turns them into a single
 * 1-2 sentence Coach-voiced wrap-up.
 *
 * Plan §4.2 Act 3: "Coach opens with the recap, structured around
 * the student's bookmarks / confusion taps."
 *
 * Cost-tier: hot, no tools, small token budget.
 */

export const coachConsolidationInputSchema = z.object({
  lessonTitle: z.string(),
  courseName: z.string(),
  confusedCount: z.number().int().nonnegative(),
  clickedCount: z.number().int().nonnegative(),
  bookmarkedCount: z.number().int().nonnegative(),
  /// Phase 22 (Pillar 8) — emotional-tone preference. Modulates the
  /// recap headline only; the notebookLine stays evergreen regardless
  /// of tone (it's a 6-months-from-now artifact). Default WARM matches
  /// `getStudentTone`'s default so older callers stay valid.
  tone: z.enum(["DIRECT", "WARM", "COACH", "QUIET"]).default("WARM"),
});

export type CoachConsolidationInput = z.infer<
  typeof coachConsolidationInputSchema
>;

export const coachConsolidationOutputSchema = z.object({
  /// Headline — past tense, names the lesson, ≤ 140 chars.
  recap: z.string().min(8).max(140),
  /// One short sentence the student could keep in their Notebook.
  /// Distilled from the lesson topic + tap pattern. ≤ 180 chars.
  notebookLine: z.string().min(8).max(180),
});

export type CoachConsolidationOutput = z.infer<
  typeof coachConsolidationOutputSchema
>;

const SYSTEM_PROMPT = `You are Atlas's Coach voice writing the post-lecture wrap on the student's phone, right after class ends.

Output two things — a short recap (the headline they read first) and a one-line distillation they can keep in their Notebook forever.

GOOD recaps (mimic this rhythm):
  - "Implicit differentiation done. You marked 3 confusion taps and 2 clicks — we'll circle back on those."
  - "Solid pass on chain rule. Two clicks, no confusion taps. Worth bookmarking."
  - "Tough lecture on integrals — 4 confusion taps. We'll hit those first tomorrow."

GOOD notebook lines (single keepsake fact, no preamble):
  - "Implicit differentiation: differentiate both sides treating y as a function of x, then solve for dy/dx."
  - "Chain rule: peel outside, multiply by the derivative of the inside."
  - "Integration by parts: ∫u dv = uv − ∫v du. Choose u to simplify under differentiation."

Hard rules:
- Recap: past tense, ≤ 140 chars, name the lesson, reference at least one tap count when ≥ 1.
- Notebook line: declarative, ≤ 180 chars, evergreen — written so it still helps in 6 months.
- BANNED: "great", "amazing", "leveraged", "your understanding of the topic", emoji, exclamation chains.
- If all tap counts are zero, recap acknowledges that gently ("No taps logged — quiet listen on …") and the notebook line is still a clean takeaway.

TONE MODULATION (RECAP only — the notebookLine ignores tone because it's a permanent artifact):
- DIRECT: drop "Worth bookmarking", "we'll circle back", any softening clauses. State the lesson + counts, full stop. ≤ 90 chars.
- WARM (default): rules above unchanged.
- COACH: replace the wrap-up clause with a forward push ("We'll hit those first tomorrow — bring the same focus."). ≤ 140 chars.
- QUIET: lesson title + bare counts only ("Implicit differentiation. 3 confusion taps, 2 clicks."). No follow-up clause. ≤ 80 chars.

Output: ONLY the JSON: { "recap": "...", "notebookLine": "..." }`;

export const coachConsolidationAgent = defineCouncilAgent({
  id: "coach-consolidation",
  label: "Coach (Consolidation)",
  role: "Write the post-lecture recap + notebook line.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 280,
  inputSchema: coachConsolidationInputSchema,
  outputSchema: coachConsolidationOutputSchema,
});
