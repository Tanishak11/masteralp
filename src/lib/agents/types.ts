import type { z } from "zod/v4";
import type { AgentMemoryType } from "@/generated/prisma/client";
import type { AgentCapturePayload } from "@/lib/types/atlas-edu";

/**
 * Context threaded into every tool call. Injected by the orchestrator from the
 * authenticated NextAuth session — tools never trust agent-supplied
 * studentId/courseId, defending against prompt-injection attempts that try to
 * exfiltrate another student's data.
 */
export type AgentContext = {
  studentId: string;
  /// null for student-global agents (e.g. cross-course preferences). Most
  /// agents are course-scoped.
  courseId: string | null;
  /// Optional marker for /ops/ai-spend attribution.
  universityId?: string | null;
};

/**
 * One agent tool. Use defineTool() to construct.
 */
export type AgentTool<Schema extends z.ZodType = z.ZodType> = {
  name: string;
  description: string;
  schema: Schema;
  /// Returns a JSON-serializable result. Throw to signal an error to the model
  /// — the orchestrator catches and feeds the message back as a tool_result
  /// with is_error: true so the agent can decide whether to recover.
  execute: (args: z.infer<Schema>, ctx: AgentContext) => Promise<unknown>;
};

/**
 * Definition of an agent. System prompt + which tools it may call + which
 * memory types it may read or write. The orchestrator enforces the whitelists.
 */
export type AgentDef = {
  /// Stable identifier used in logging, AgentMemory.source, and the Memory
  /// agent's eviction policy. Format: "snake_case[:variant]".
  id: string;
  /// Plain-English label for /ops dashboards.
  label: string;
  /// System prompt. The orchestrator prepends a memory block built from
  /// `memoryReadTypes`.
  systemPrompt: string;
  /// Tool names this agent is allowed to call. The orchestrator filters the
  /// global registry by this list before sending tools to the model.
  toolNames: readonly string[];
  /// Memory types whose entries are injected as a system-prompt prefix.
  /// Empty = no memory injection.
  memoryReadTypes: readonly AgentMemoryType[];
  /// Memory types this agent may write via the memory_write tool. Enforced
  /// inside that tool's execute() — orchestrator passes the agent id through.
  memoryWriteTypes: readonly AgentMemoryType[];
  /// Hard cap on tool-use loop iterations. Defaults to 8 in the orchestrator.
  maxTurns?: number;
  /// Token budget for each model call. Defaults to 4096.
  maxTokens?: number;
  /// Model override. Defaults to DEFAULT_AGENT_MODEL (gpt-4o-mini).
  model?: string;
};

/**
 * Caller-facing chat message shape for orchestrator inputs. Provider-agnostic
 * so route handlers don't need to import OpenAI / Anthropic SDK types.
 */
export type ChatMessageInput = {
  role: "user" | "assistant";
  content: string;
};

/**
 * Per-call trace recorded for /ops debugging and stored in
 * PathPlanCache.agentTrace. Keeps a compact log of which tools were called and
 * with what args — never the model's raw chain-of-thought tokens.
 */
export type AgentTrace = {
  agentId: string;
  startedAt: string;
  completedAt: string;
  turns: number;
  toolCalls: Array<{
    name: string;
    args: unknown;
    durationMs: number;
    isError: boolean;
  }>;
  inputTokens: number;
  outputTokens: number;
  stopReason: string | null;
  /// Phase 12 — identifies which PromptCandidate or eval override was used.
  /// Null when the agent ran with its source-code system prompt.
  promptVersion?: string | null;
};

export type AgentRunResult = {
  text: string;
  trace: AgentTrace;
  /// Phase 20 — populated only when `ATLAS_EDU_TRACE_CAPTURE=1`. Carries the
  /// full chat-completion request + raw OpenAI response + tool-call log so
  /// `councilCall` can persist a training trace via `captureTrace`.
  capture?: AgentCapturePayload;
};
