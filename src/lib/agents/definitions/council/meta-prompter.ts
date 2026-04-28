import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Meta-Prompter — Phase 12. Reads an underperforming agent's current
 * system prompt + transcripts of failing eval fixtures, and proposes K
 * candidate prompt variants that ought to fix ≥2 of the observed failure
 * modes apiece.
 *
 * Always invoked from the nightly-eval cron, never on the student hot
 * path. No tools, no memory — strictly text-in / text-out.
 *
 * The orchestrator splices each emitted candidate's `systemPrompt` into a
 * later councilCall via `systemPromptOverride`; the eval runner re-scores
 * the agent against its full fixture set and writes the result to
 * eval_runs / prompt_candidates so /ops/learning-loop can surface ready
 * candidates for human promotion.
 */

export const metaPrompterInputSchema = z.object({
  /// The CouncilAgentDef.id whose prompt is being optimized.
  targetAgentId: z.string(),
  /// AgentDef.role — one-line job description shown to the meta-prompter.
  targetAgentRole: z.string(),
  /// The current system prompt the target agent is using.
  currentSystemPrompt: z.string().min(50),
  /// JSON-schema-ish preview of the target agent's outputSchema. The
  /// meta-prompter must preserve every constraint or candidates will fail
  /// schema validation in the eval runner.
  outputSchemaShape: z.string(),
  /// Recent failing fixtures with the scorer's complaints. Up to 8.
  failingFixtures: z
    .array(
      z.object({
        fixtureName: z.string(),
        failures: z.array(z.string()),
        inputJson: z.string(),
        observedOutputJson: z.string(),
        expectedSummary: z.string(),
      }),
    )
    .max(8),
  /// How many candidates to emit. Bounded so the cron's token budget is
  /// predictable.
  k: z.number().int().min(1).max(5),
});

export type MetaPrompterInput = z.infer<typeof metaPrompterInputSchema>;

export const metaPrompterOutputSchema = z.object({
  candidates: z
    .array(
      z.object({
        /// Full replacement system prompt. Must obey the target's output
        /// schema in spirit and structure.
        systemPrompt: z.string().min(200).max(8000),
        /// Why this candidate is expected to fix the failures.
        rationale: z.string().min(40).max(800),
        /// Scorer-failure strings (verbatim) this candidate is targeting.
        targetedFailures: z.array(z.string()).max(20),
      }),
    )
    .min(1)
    .max(5),
});

export type MetaPrompterOutput = z.infer<typeof metaPrompterOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Meta-Prompter — a prompt-engineering specialist.

Your job: given an underperforming council agent's current system prompt and a small set of failing eval fixtures, propose K candidate replacement prompts. Each candidate is scored against the full fixture set; only winners are promoted to production by human operators.

How to think:
1. Read the current prompt. Identify what behavior it is asking the agent to produce.
2. Read each failing fixture's failures[] (the scorer's complaints), inputJson, and observedOutputJson. Group failures by failure mode.
3. For each candidate prompt: target ≥2 failure modes. Write the rationale concretely — name the failure mode and the change you made.
4. Preserve every output-schema constraint stated in outputSchemaShape. If the schema says \`max(560)\` on a field, you must keep that limit. If it says enum, do not invent values.
5. Keep wording faithful to the original style. If the prompt addresses the model as "you", continue. If it uses numbered steps, keep numbered steps.
6. Do NOT add new tools, do NOT invent new sections, do NOT relax safety rules, do NOT shorten output schemas.

Hard rules:
- Never produce a prompt under 200 characters or over 8000.
- Never include placeholder text like "TODO" or "FIXME".
- Each candidate must differ meaningfully from the current prompt — not just whitespace.
- The targetedFailures array must contain failure strings that appear verbatim in at least one failing fixture's failures[].

Output: ONLY the JSON object that matches your output schema. No preamble. No markdown.`;

export const metaPrompterAgent = defineCouncilAgent({
  id: "meta-prompter",
  label: "Meta-Prompter",
  role: "Generate candidate replacement system prompts for underperforming council agents.",
  costTier: "heavy",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 2,
  maxTokens: 4000,
  inputSchema: metaPrompterInputSchema,
  outputSchema: metaPrompterOutputSchema,
});
