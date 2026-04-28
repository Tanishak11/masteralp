import type { z } from "zod/v4";
import type { AgentDef, AgentContext, AgentTrace } from "../types";

/**
 * Council agent — a typed wrapper around the existing AgentDef that pins
 * the input and output schemas via Zod, so callers get end-to-end typing
 * and the dispatch layer can validate both sides.
 *
 * The base AgentDef already controls toolNames + memory + model. This adds:
 *   - inputSchema:   what the agent expects as structured input (we
 *                    serialize as JSON in the user message)
 *   - outputSchema:  what the agent must emit (we parse the final
 *                    assistant message as JSON and validate)
 *   - costTier:      hot / warm / heavy — informs model + retry policy
 *   - role:          the "job description" used in /ops dashboards
 */
export type CostTier = "hot" | "warm" | "heavy";

export type CouncilAgentDef<
  In extends z.ZodTypeAny = z.ZodTypeAny,
  Out extends z.ZodTypeAny = z.ZodTypeAny,
> = AgentDef & {
  inputSchema: In;
  outputSchema: Out;
  costTier: CostTier;
  role: string;
};

/**
 * Result of a single council call. Wraps the typed parsed output and the
 * AgentTrace for /ops + DirectorTick.trace persistence.
 *
 * Phase 26 — `humanReviewRequired` is set by the Verifier wrapper
 * (`src/lib/agents/council/verify.ts`) when the verify-and-retry loop
 * exhausted its retries with the upstream agent's output still flagged.
 * Direct `councilCall` invocations leave the field undefined (treated as
 * false by consumers).
 */
export type CouncilCallResult<Out extends z.ZodTypeAny> = {
  agentId: string;
  output: z.infer<Out>;
  trace: AgentTrace;
  humanReviewRequired?: boolean;
  /// Phase 12 — identifies the PromptCandidate / override version used for
  /// this call. Mirrors trace.promptVersion. Undefined when the source-code
  /// prompt is in effect.
  promptVersion?: string;
};

/**
 * Helper to assert a council agent definition. TypeScript will infer In/Out
 * from the schemas, giving each call site full structural typing without
 * manual generic threading.
 */
export function defineCouncilAgent<
  In extends z.ZodTypeAny,
  Out extends z.ZodTypeAny,
>(spec: CouncilAgentDef<In, Out>): CouncilAgentDef<In, Out> {
  return spec;
}

/**
 * Re-export so dispatchers can describe the context they receive without
 * importing two paths.
 */
export type { AgentContext };
