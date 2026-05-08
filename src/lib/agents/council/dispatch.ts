import type { z } from "zod/v4";
import { logger } from "@/lib/logger";
import { runAgent } from "../orchestrator";
import { buildToolRegistry } from "../tools";
import type { AgentTool, AgentContext } from "../types";
import type { CouncilAgentDef, CouncilCallResult } from "./types";
import { getActiveSystemPrompt } from "./active-prompt";
import { captureTrace } from "@/lib/services/atlas-edu/trace-capture";

/**
 * Council dispatch — Phase 3 entry point.
 *
 * One call site for every council agent. Handles:
 *   1. JSON-encoding the typed input as the user message
 *   2. Invoking the orchestrator with the agent's tool whitelist
 *   3. Parsing the JSON output (with fence stripping + balanced-brace
 *      recovery, mirroring the legacy planner runner)
 *   4. Validating against the agent's outputSchema
 *   5. One retry on schema-validation failure with a "your last output
 *      failed schema X, fix and resend" follow-up message
 *
 * Returns a typed `CouncilCallResult` with the parsed output and the
 * AgentTrace for tick-log persistence.
 *
 * On exhausted retries the function throws — the caller (Director runner)
 * catches and falls back to the prior plan or surfaces 503.
 */
export async function councilCall<
  In extends z.ZodTypeAny,
  Out extends z.ZodTypeAny,
>(args: {
  agent: CouncilAgentDef<In, Out>;
  ctx: AgentContext;
  input: z.infer<In>;
  registry?: Map<string, AgentTool>;
  /// Optional override; defaults to 1 (one retry on validation failure).
  validationRetries?: number;
  /// Phase 12 — explicit prompt override (used by the eval runner). When
  /// omitted, dispatch consults the active-prompt cache for any
  /// PromptCandidate promoted for this agent.id; cache miss = source-code
  /// prompt.
  systemPromptOverride?: string;
  /// Phase 12 — explicit promptVersion label paired with an override. When
  /// omitted alongside `systemPromptOverride`, defaults to "override". The
  /// active-prompt cache supplies the candidate's id automatically.
  promptVersion?: string;
}): Promise<CouncilCallResult<Out>> {
  const { agent, ctx } = args;
  const registry = args.registry ?? buildToolRegistry();
  const maxRetries = args.validationRetries ?? 1;

  // Phase 12 prompt resolution. Explicit overrides win (eval runs supply
  // their own); otherwise consult the active-prompt cache for any
  // PromptCandidate the operator has promoted for this agent. Cache miss
  // (no row, expired entry, or DB error) leaves the override undefined and
  // the orchestrator uses agent.systemPrompt.
  let effectiveOverride = args.systemPromptOverride;
  let effectiveVersion = args.promptVersion;
  if (effectiveOverride && !effectiveVersion) effectiveVersion = "override";
  if (!effectiveOverride) {
    const active = await getActiveSystemPrompt(agent.id);
    if (active) {
      effectiveOverride = active.systemPrompt;
      effectiveVersion = active.promptVersion;
    }
  }

  // Validate input on the way in so misuse fails close to the caller.
  const inputParse = agent.inputSchema.safeParse(args.input);
  if (!inputParse.success) {
    throw new Error(
      `councilCall(${agent.id}): input failed schema validation: ${inputParse.error.message.slice(0, 200)}`,
    );
  }

  const userMessage = serializeInput(args.input);

  let lastErr: string | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const inputContent =
      attempt === 0
        ? userMessage
        : `${userMessage}\n\nYour previous response failed schema validation: ${lastErr}\n\nReturn ONLY the JSON object that conforms to the schema. No preamble. No markdown.`;

    const result = await runAgent({
      agent,
      ctx,
      toolRegistry: registry,
      input: inputContent,
      systemPromptOverride: effectiveOverride,
      promptVersion: effectiveVersion ?? null,
    });

    if (!result.text) {
      lastErr = "empty assistant output";
      continue;
    }

    let parsed: unknown;
    try {
      parsed = parseStructuredOutput(result.text);
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      logger.warn(`councilCall(${agent.id}): output unparseable on attempt ${attempt}`, {
        agentId: agent.id,
        error: lastErr,
        sample: result.text.slice(0, 200),
      });
      continue;
    }

    const validated = agent.outputSchema.safeParse(parsed);
    if (!validated.success) {
      lastErr = validated.error.message.slice(0, 400);
      logger.warn(`councilCall(${agent.id}): output failed schema on attempt ${attempt}`, {
        agentId: agent.id,
        error: lastErr,
      });
      continue;
    }

    // Phase 20 — fire-and-forget training-trace capture. Gated by env at the
    // service layer; no-op when capture is off. We pass the parsed output
    // (not the raw text) so the dataset-builder writes verified-shape data.
    if (result.capture) {
      void captureTrace({
        agentId: agent.id,
        promptVersion: effectiveVersion ?? "incumbent",
        ctx,
        capture: result.capture,
        finalOutput: validated.data,
      });
    }

    return {
      agentId: agent.id,
      output: validated.data as z.infer<Out>,
      trace: result.trace,
      promptVersion: effectiveVersion,
    };
  }

  throw new Error(
    `councilCall(${agent.id}): exhausted ${maxRetries + 1} attempts; last error: ${lastErr}`,
  );
}

/**
 * Serialize a structured input as the user-message body. JSON keeps it
 * unambiguous and trivially parseable should we ever inspect the message
 * stream in /ops.
 */
function serializeInput(input: unknown): string {
  return [
    "Structured input (JSON):",
    "```json",
    JSON.stringify(input, null, 2),
    "```",
    "",
    "Respond with ONLY the JSON object that matches your output schema. No preamble. No markdown fence is required but allowed.",
  ].join("\n");
}

/**
 * Parse a JSON object out of the model's response text. Tolerates a
 * ```json ... ``` fence and any preamble before the first balanced
 * top-level object. Mirrors the legacy planner runner's parser exactly so
 * council outputs are at least as forgiving.
 */
export function parseStructuredOutput(text: string): unknown {
  const trimmed = text.trim();
  const fenceStripped = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
    : trimmed;

  const start = fenceStripped.indexOf("{");
  if (start === -1) throw new Error("no JSON object in council output");
  let depth = 0;
  let inStr = false;
  let escape = false;
  let end = -1;
  for (let i = start; i < fenceStripped.length; i++) {
    const ch = fenceStripped[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === "\\") {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) throw new Error("unbalanced JSON object in council output");
  return JSON.parse(fenceStripped.slice(start, end + 1));
}
