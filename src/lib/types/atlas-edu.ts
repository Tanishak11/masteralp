import type OpenAI from "openai";

/**
 * Phase 20 — Atlas-Edu-LM shared types.
 *
 * Trace capture, dataset-builder, and shadow-eval all share these shapes so
 * the JSONL the dataset-builder emits is a structural subset of what ends
 * up in `agent_training_traces.messages` — preserving the OpenAI-compatible
 * tool-call format end-to-end.
 */

export type ChatMessageJson =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }>;
    }
  | { role: "tool"; tool_call_id: string; content: string };

/** OpenAI tool spec (`{ type: "function", function: { name, description, parameters } }`). */
export type ToolDefinitionJson = OpenAI.Chat.Completions.ChatCompletionTool;

export type CapturedToolCall = {
  name: string;
  args: unknown;
  durationMs: number;
  isError: boolean;
};

/**
 * Payload assembled inside `runAgent` when capture is enabled. Threaded
 * back through `AgentRunResult.capture` so `councilCall` can attach the
 * parsed council output and persist via `captureTrace`.
 */
export type AgentCapturePayload = {
  systemPrompt: string;
  messages: ChatMessageJson[];
  toolDefinitions: ToolDefinitionJson[];
  toolCalls: CapturedToolCall[];
  rawCompletion: unknown;
  modelUsed: string;
  inputTokens: number;
  outputTokens: number;
  stopReason: string | null;
};

export type DatasetSplits = {
  train: number;
  val: number;
};

export type DatasetManifest = {
  totalExamples: number;
  agentBreakdown: Record<string, number>;
  splits: DatasetSplits;
  splitCounts: { train: number; val: number };
  tracesIncludedRange: { from: string | null; to: string | null };
  jsonlPath: string;
};

export type ShadowEvalSummary = {
  modelVersionId: string;
  modelVersionName: string;
  fixturesRun: number;
  fixturesPassedCouncil: number;
  fixturesPassedDistilled: number;
  meanAgreement: number;
  totalCouncilCostUsd: number;
  totalDistilledCostUsd: number;
  meanCouncilLatencyMs: number;
  meanDistilledLatencyMs: number | null;
  errorCount: number;
};
