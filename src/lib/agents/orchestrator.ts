import type OpenAI from "openai";
import { logger } from "@/lib/logger";
import { trackAIUsage } from "@/lib/services/ai-usage-tracker";
import { DEFAULT_AGENT_MODEL, getModelClient } from "./client";
import type { AgentContext, AgentDef, AgentRunResult, AgentTool, AgentTrace, ChatMessageInput } from "./types";
import { pickTools, toolToOpenAISpec } from "./tools/registry";
import { readMemoryAsPrompt } from "./memory/reader";
import type {
  ChatMessageJson,
  ToolDefinitionJson,
} from "@/lib/types/atlas-edu";

type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;

/**
 * Run an agent to completion (non-streaming). Returns the final assistant text
 * plus a trace for /ops debugging.
 *
 * The loop:
 *   1. Build messages (initial user prompt or supplied history).
 *   2. Call the model with the tool whitelist.
 *   3. If finish_reason is "tool_calls", run each tool_call in parallel,
 *      append the assistant message + one tool message per call, and repeat.
 *      Otherwise return the text.
 *   4. Cap loop at agent.maxTurns (default 8) to prevent runaway agents.
 *
 * Tool execution is wrapped in try/catch — errors are reported to the model
 * via a tool message containing the error string so it can decide whether to
 * retry or apologize.
 */
export async function runAgent(opts: {
  agent: AgentDef;
  ctx: AgentContext;
  toolRegistry: Map<string, AgentTool>;
  /// Either a one-shot prompt string OR a full message history (for tutor
  /// chat where prior turns matter).
  input: string | ChatMessageInput[];
  /// Phase 12 — when set, replaces the agent's source-code systemPrompt for
  /// this single call. Memory injection is still appended on top. Used by
  /// the eval runner (candidate prompts) and by the active-prompt cache
  /// (promoted PromptCandidate rows on the production hot path).
  systemPromptOverride?: string;
  /// Phase 12 — attribution label for the override. Flows into trace and
  /// AIUsageEvent.feature so /ops/ai-spend slices spend by prompt version.
  promptVersion?: string | null;
}): Promise<AgentRunResult> {
  const { agent, ctx, toolRegistry, input, systemPromptOverride, promptVersion } = opts;
  const tools = pickTools(toolRegistry, agent.toolNames);
  const toolByName = new Map(tools.map((t) => [t.name, t]));
  const toolSpecs = tools.map(toolToOpenAISpec);
  const captureEnabled = process.env.ATLAS_EDU_TRACE_CAPTURE === "1";
  let lastRawCompletion: unknown = null;

  const memoryBlock = agent.memoryReadTypes.length
    ? await readMemoryAsPrompt({
        studentId: ctx.studentId,
        courseId: ctx.courseId,
        types: agent.memoryReadTypes,
      })
    : "";
  const basePrompt = systemPromptOverride ?? agent.systemPrompt;
  const system = memoryBlock
    ? `${basePrompt}\n\n## What you know about this student\n${memoryBlock}`
    : basePrompt;

  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...(typeof input === "string"
      ? [{ role: "user" as const, content: input }]
      : input.map((m) => ({ role: m.role, content: m.content }))),
  ];

  const trace: AgentTrace = {
    agentId: agent.id,
    startedAt: new Date().toISOString(),
    completedAt: "",
    turns: 0,
    toolCalls: [],
    inputTokens: 0,
    outputTokens: 0,
    stopReason: null,
    promptVersion: promptVersion ?? null,
  };

  const maxTurns = agent.maxTurns ?? 8;
  const model = agent.model ?? DEFAULT_AGENT_MODEL;
  const maxTokens = agent.maxTokens ?? 4096;
  const client = getModelClient(model);

  let finalText = "";
  for (let turn = 0; turn < maxTurns; turn += 1) {
    trace.turns = turn + 1;
    let response: OpenAI.Chat.Completions.ChatCompletion;
    try {
      response = await client.chat.completions.create({
        model,
        max_tokens: maxTokens,
        messages,
        tools: toolSpecs.length ? toolSpecs : undefined,
      });
    } catch (err) {
      logger.error("Agent model call failed", { agentId: agent.id, turn, error: err instanceof Error ? err.message : String(err) });
      throw err;
    }
    if (captureEnabled) lastRawCompletion = response;

    trace.inputTokens += response.usage?.prompt_tokens ?? 0;
    trace.outputTokens += response.usage?.completion_tokens ?? 0;
    const choice = response.choices[0];
    trace.stopReason = choice?.finish_reason ?? null;

    const message = choice?.message;
    if (!message) {
      throw new Error("Agent model returned no message");
    }

    const toolCalls = message.tool_calls ?? [];

    if (choice?.finish_reason !== "tool_calls" || toolCalls.length === 0) {
      finalText = (message.content ?? "").trim();
      break;
    }

    // Tool-use turn: append the assistant message with its tool_calls, then
    // one tool message per call.
    messages.push({
      role: "assistant",
      content: message.content ?? "",
      tool_calls: toolCalls,
    });

    const toolResults = await Promise.all(
      toolCalls.map(async (call) => {
        if (call.type !== "function") {
          return { tool_call_id: call.id, content: `Unsupported tool call type: ${call.type}` };
        }
        const startedAt = Date.now();
        const tool = toolByName.get(call.function.name);
        if (!tool) {
          trace.toolCalls.push({ name: call.function.name, args: call.function.arguments, durationMs: 0, isError: true });
          return {
            tool_call_id: call.id,
            content: `Tool not available: ${call.function.name}`,
          };
        }
        let parsedArgs: unknown;
        try {
          parsedArgs = call.function.arguments ? JSON.parse(call.function.arguments) : {};
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          trace.toolCalls.push({ name: call.function.name, args: call.function.arguments, durationMs: Date.now() - startedAt, isError: true });
          return {
            tool_call_id: call.id,
            content: `Error: tool arguments are not valid JSON (${message})`,
          };
        }
        try {
          const validated = tool.schema.parse(parsedArgs);
          const result = await tool.execute(validated, ctx);
          trace.toolCalls.push({ name: call.function.name, args: parsedArgs, durationMs: Date.now() - startedAt, isError: false });
          return {
            tool_call_id: call.id,
            content: JSON.stringify(result),
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          logger.warn("Agent tool call failed", { agentId: agent.id, tool: call.function.name, error: message });
          trace.toolCalls.push({ name: call.function.name, args: parsedArgs, durationMs: Date.now() - startedAt, isError: true });
          return {
            tool_call_id: call.id,
            content: `Error: ${message}`,
          };
        }
      }),
    );

    for (const r of toolResults) {
      messages.push({ role: "tool", tool_call_id: r.tool_call_id, content: r.content });
    }
  }

  trace.completedAt = new Date().toISOString();

  // Fire-and-forget /ops/ai-spend attribution.
  void trackAIUsage({
    provider: "openai",
    model,
    inputTokens: trace.inputTokens,
    outputTokens: trace.outputTokens,
    feature: promptVersion ? `agent:${agent.id}:${promptVersion}` : `agent:${agent.id}`,
    userId: ctx.studentId,
    universityId: ctx.universityId ?? undefined,
    courseId: ctx.courseId ?? undefined,
    latencyMs: Date.parse(trace.completedAt) - Date.parse(trace.startedAt),
    success: !!finalText,
  });

  if (captureEnabled && finalText) {
    // Append the final assistant turn so the captured `messages` array is a
    // complete training example: system → user → ...tool turns... → final
    // assistant. The dataset-builder writes this verbatim to JSONL.
    const captureMessages: ChatMessageJson[] = [
      ...(messages as unknown as ChatMessageJson[]),
      { role: "assistant", content: finalText },
    ];
    return {
      text: finalText,
      trace,
      capture: {
        systemPrompt: system,
        messages: captureMessages,
        toolDefinitions: toolSpecs as ToolDefinitionJson[],
        toolCalls: trace.toolCalls,
        rawCompletion: lastRawCompletion,
        modelUsed: model,
        inputTokens: trace.inputTokens,
        outputTokens: trace.outputTokens,
        stopReason: trace.stopReason,
      },
    };
  }

  return { text: finalText, trace };
}
