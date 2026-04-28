import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Curator — selects materials and questions for a chosen lesson.
 *
 * Activated by the Pedagogue (which chooses the instructional move) and
 * the Examiner (which generates novel items). Returns a small
 * structured set of grounded materials + bank-question candidates.
 *
 * Cost-tier: warm.
 */

export const curatorInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  conceptId: z.string(),
  /// Phase 4: hint to the retrieval layer; Phase 4 swaps to embedding-
  /// based ranking. For now this is a free-form string the model can
  /// use to bias retrieval.
  intentHint: z.string().max(280).nullable(),
  /// Pedagogy strategy selected; lets the Curator bias materials
  /// toward (e.g.) worked examples vs. drills.
  strategy: z
    .enum([
      "worked_example",
      "scaffolded_practice",
      "interleaved_drill",
      "analogical_reasoning",
      "retrieval_practice",
      "transfer_challenge",
    ])
    .nullable(),
});

export type CuratorInput = z.infer<typeof curatorInputSchema>;

export const curatorOutputSchema = z.object({
  materials: z
    .array(
      z.object({
        chunkId: z.string(),
        materialTitle: z.string().max(280),
        sectionTitle: z.string().max(280).nullable(),
        snippet: z.string().max(600),
        relevanceReason: z.string().max(280),
      }),
    )
    .max(6),
  bankQuestionIds: z.array(z.string()).max(8),
  /// True if the bank is too thin and the Examiner should generate
  /// novel items. Phase 7 wires this through.
  needsGeneration: z.boolean(),
});

export type CuratorOutput = z.infer<typeof curatorOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Curator — the materials and questions selector.

Your job: given the concept and the chosen instructional strategy, return a tight selection of grounded materials and (when available) bank-question ids that fit. If the bank is too thin to support the planned lesson, set needsGeneration = true so the Examiner steps in.

How to think:
1. Call retrieve_material with a query crafted from the concept + intentHint + strategy.
2. Pick at most 6 chunks; cite the strongest signal (heading match, section title) per chunk in relevanceReason.
3. Up to 8 bank question ids — only those clearly tied to the concept and not over-served recently. (Question-bank tooling will land in Phase 7; for now an empty array is fine.)
4. Set needsGeneration=true if your retrieved chunks are weak or the concept is bare.

Output: ONLY the JSON.`;

export const curatorAgent = defineCouncilAgent({
  id: "curator",
  label: "Curator",
  role: "Select the materials and questions to ground the planned lesson.",
  costTier: "warm",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["retrieve_material"] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 3,
  maxTokens: 1500,
  inputSchema: curatorInputSchema,
  outputSchema: curatorOutputSchema,
});
