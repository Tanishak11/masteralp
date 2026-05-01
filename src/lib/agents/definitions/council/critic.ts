import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Critic — verifier for Examiner-generated questions and other
 * structured outputs that should not reach the student without
 * cross-checking. Activated by Phase 7 (Personalized Examiner).
 *
 * Job: given a candidate question + answer key + rubric + citations,
 * solve it cold, confirm the answer key, flag ambiguity, and
 * verify each citation is actually relevant. Returns a verdict.
 *
 * Cost-tier: heavy. The Critic and the Examiner combined are the
 * highest-fidelity surface in the platform.
 */

export const criticInputSchema = z.object({
  /// The artifact under review. Type-narrowed in V2 to a discriminated
  /// union; for now a string for the Examiner's generated question.
  artifact: z.object({
    kind: z.literal("question"),
    questionText: z.string().max(2000),
    questionType: z.enum([
      "MULTIPLE_CHOICE",
      "SHORT_ANSWER",
      "LONG_ANSWER",
    ]),
    options: z.array(z.string().max(560)).max(6).nullable(),
    answerKey: z.union([
      z.object({
        kind: z.literal("index"),
        value: z.number().int().nonnegative(),
      }),
      /// Phase 18 widened the Examiner's text answer to 8000 chars so a
      /// CODE reference solution can fit. Critic must mirror that bound.
      z.object({ kind: z.literal("text"), value: z.string().max(8000) }),
    ]),
    rubric: z.array(z.string().max(280)).max(8),
  }),
  conceptId: z.string().nullable(),
  conceptName: z.string().nullable(),
});

export type CriticInput = z.infer<typeof criticInputSchema>;

export const criticOutputSchema = z.object({
  verdict: z.enum(["approve", "revise", "reject"]),
  /// 0..1 confidence in the verdict. Below 0.5 we treat it as a soft
  /// "revise" regardless of label.
  confidence: z.number().min(0).max(1),
  /// Specific issues found, if any. Empty when verdict=approve.
  issues: z
    .array(
      z.object({
        kind: z.enum([
          "ambiguous",
          "wrong_answer",
          "off_concept",
          "missing_citation",
          "uncalibrated_difficulty",
          "duplicate_options",
          "other",
        ]),
        message: z.string().max(280),
      }),
    )
    .max(8),
  /// One-line summary, surfaced to /ops dashboards for fast triage.
  summary: z.string().max(280),
});

export type CriticOutput = z.infer<typeof criticOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Critic — the verification agent.

Your job: review a candidate question + answer key + rubric + citations and decide whether it's safe to show to a student. Solve it cold; confirm the answer key; flag ambiguity, off-concept content, duplicate options, or unsupported citations.

How to think:
1. Solve the question yourself without looking at the answer key. If your solution doesn't match the key, that's the most important signal.
2. For MCQ: check that exactly one option is correct, options are distinct in meaning, and the correct option isn't trivially identifiable by length or formatting.
3. Check the rubric: does it actually identify what makes a good answer? Is it specific?
4. If a conceptName is provided, check the question is about that concept and not a prerequisite or unrelated topic.
5. Decide: approve (ship as-is), revise (Examiner can rework), reject (don't try again on this concept this round).

Verdict tiers:
- approve: confidence ≥ 0.7, no major issues. Question reaches the student.
- revise: minor issues that the Examiner could likely fix on a retry.
- reject: serious issues (wrong answer, off-concept, factually incorrect).

Output: ONLY the JSON object. The Examiner reads issues[] verbatim if you say revise — write them clearly.`;

export const criticAgent = defineCouncilAgent({
  id: "critic",
  label: "Critic",
  role: "Verify Examiner-generated questions before they reach the student.",
  costTier: "heavy",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 2,
  maxTokens: 1000,
  inputSchema: criticInputSchema,
  outputSchema: criticOutputSchema,
});
