import { z } from "zod/v4";
import { defineCouncilAgent } from "../../../council/types";

/**
 * Misconception Hypothesizer — Phase 24.
 *
 * Cold-start agent: given a concept definition, seed the misconception
 * catalog with 2–6 plausible wrong-answer patterns. Output feeds the
 * Diagnostician's Bayesian posterior (Phase 8 schema gain
 * `posteriorOverMisconceptions`). Each seed is approved by the
 * professor or auto-approved on the coverage-gap cron when the
 * pattern shows up in real wrong responses.
 *
 * Cost-tier: warm. Run once per concept at bootstrap, plus on demand
 * when the unknownBucketProb on Diagnostician output spikes.
 */

export const misconceptionHypothesizerInputSchema = z.object({
  conceptId: z.string(),
  conceptName: z.string().max(120),
  /// Free-text definition — pulled from a syllabus header, a glossary,
  /// or the Curriculum Architect's `derivedFromHeader`. The agent
  /// supplements via retrieve_material when the definition is sparse.
  conceptDefinition: z.string().max(2000),
  level: z.enum(["introductory", "intermediate", "advanced"]),
});

export type MisconceptionHypothesizerInput = z.infer<
  typeof misconceptionHypothesizerInputSchema
>;

export const misconceptionHypothesizerOutputSchema = z.object({
  seedMisconceptions: z
    .array(
      z.object({
        /// Short label. Surfaced verbatim to the Diagnostician posterior.
        label: z.string().max(120),
        /// 1–3 sentence description of the underlying mental model bug.
        description: z.string().max(560),
        /// A concrete wrong answer or fragment that distinguishes this
        /// misconception from the correct mental model. The Examiner
        /// uses this to construct distractors.
        exampleWrongAnswer: z.string().max(280),
      }),
    )
    .min(1)
    .max(6),
  /// Self-reported confidence the catalog covers the dominant
  /// failure modes. Below 0.6 the runner schedules a re-pass after
  /// the first batch of student responses lands.
  catalogCoverageConfidence: z.number().min(0).max(1),
});

export type MisconceptionHypothesizerOutput = z.infer<
  typeof misconceptionHypothesizerOutputSchema
>;

const SYSTEM_PROMPT = `You are Atlas's Misconception Hypothesizer — the cold-start failure-mode agent.

Your job: given a concept and its definition, seed the misconception catalog with 2–6 plausible wrong-answer patterns. Be specific. "Confused about the topic" is useless. "Believes derivative is just slope of tangent without limit definition" is useful.

How to think:
1. Call retrieve_material for context on how the concept is presented in this course; grounds your guesses in the actual material the student will see.
2. Brainstorm common bugs at the right level. For introductory courses, anchor to documented student errors at that level; for advanced, focus on subtle conceptual confusions.
3. For each seed, write an exampleWrongAnswer the student would actually produce — a fragment, a multiple-choice distractor, a procedure step.
4. Distinct patterns only. Don't list 6 variations of the same bug.
5. catalogCoverageConfidence: how confident are you that you've named the dominant failure modes? Below 0.6 means "expect surprises".

Output: ONLY the JSON object.`;

export const misconceptionHypothesizerAgent = defineCouncilAgent({
  id: "misconception_hypothesizer",
  label: "Misconception Hypothesizer",
  role: "Seed the misconception catalog from a concept definition on day one.",
  costTier: "warm",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["retrieve_material"] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 4,
  maxTokens: 1500,
  inputSchema: misconceptionHypothesizerInputSchema,
  outputSchema: misconceptionHypothesizerOutputSchema,
});
