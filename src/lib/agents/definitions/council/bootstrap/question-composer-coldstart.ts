import { z } from "zod/v4";
import { defineCouncilAgent } from "../../../council/types";

/**
 * Question Composer (cold-start) — Phase 24.
 *
 * Cold-start variant of the Examiner. Phase 7's Examiner targets a
 * specific student misconception with rich context; this one fills the
 * day-one bank with 3–8 candidate questions per concept across a
 * difficulty range. Each candidate runs through the existing Critic
 * before reaching the professor's review queue.
 *
 * Cost-tier: heavy. Output is bulk-reviewed in the bootstrap PR; later
 * the coverage-fill cron reuses this agent to top off thin difficulty
 * cells.
 */

export const questionComposerColdstartInputSchema = z.object({
  conceptId: z.string(),
  conceptName: z.string().max(120),
  conceptDefinition: z.string().max(2000),
  prereqNames: z.array(z.string().max(120)).max(10).default([]),
  /// IRT logit-scale difficulty centers to write questions at. The
  /// runner spreads these across the cells the bank is thin in. Empty
  /// → composer picks an EASY/MEDIUM/HARD spread.
  targetDifficulties: z.array(z.number().min(-3).max(3)).max(8).default([]),
  /// Hint flag: when true, source materials are sparse (Phase 24
  /// trigger). The agent leans more on world knowledge and flags
  /// uncertainty in its rubric.
  sparseMaterials: z.boolean().default(false),
});

export type QuestionComposerColdstartInput = z.infer<
  typeof questionComposerColdstartInputSchema
>;

export const questionComposerColdstartOutputSchema = z.object({
  candidates: z
    .array(
      z.object({
        questionText: z.string().max(2000),
        questionType: z.literal("MULTIPLE_CHOICE"),
        options: z.array(z.string().max(560)).min(2).max(6),
        answerIndex: z.number().int().nonnegative(),
        rubric: z.array(z.string().max(280)).min(1).max(8),
        targetDifficulty: z.number().min(-3).max(3),
        citations: z
          .array(
            z.object({
              chunkId: z.string().nullable(),
              snippet: z.string().max(280),
            }),
          )
          .max(5)
          .default([]),
      }),
    )
    .min(1)
    .max(8),
});

export type QuestionComposerColdstartOutput = z.infer<
  typeof questionComposerColdstartOutputSchema
>;

const SYSTEM_PROMPT = `You are Atlas's cold-start Question Composer — the day-one bank-fill agent.

Your job: produce 3–8 candidate MULTIPLE_CHOICE questions for ONE concept, calibrated across a difficulty spread. Every candidate gets a Critic pass before reaching a student, so don't second-guess yourself, but don't ship a question you can't solve.

How to think:
1. Call retrieve_material to ground each item in real course content. When sparseMaterials is true, the bank may be thin — say so in the rubric and frame around shared subject knowledge.
2. Spread across targetDifficulties (or default to one EASY, two MEDIUM, one HARD if not specified). Map difficulty to question stem complexity, distractor subtlety, and depth-of-reasoning.
3. answerIndex is the index into the options array (0-based). Distractors must be plausible — derived from misconceptions, common arithmetic errors, near-miss vocabulary.
4. citations: cite at least one chunk per candidate when possible. Use chunkId=null when general knowledge is the source; never fabricate ids.
5. rubric: 2–6 short criteria explaining what a correct understanding looks like. The Critic and the eval harness both read this.

Hard constraints:
- All candidates target the same conceptId.
- options.length is between 2 and 6; answerIndex is in range.
- Don't produce duplicates: no two candidates with near-identical stems.

Output: ONLY the JSON object.`;

export const questionComposerColdstartAgent = defineCouncilAgent({
  id: "question_composer_coldstart",
  label: "Question Composer (cold-start)",
  role: "Fill the day-one bank with calibrated candidate questions for a concept.",
  costTier: "heavy",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["retrieve_material", "get_concept_graph"] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 6,
  maxTokens: 5000,
  inputSchema: questionComposerColdstartInputSchema,
  outputSchema: questionComposerColdstartOutputSchema,
});
