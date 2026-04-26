import type Anthropic from "@anthropic-ai/sdk";
import { logger } from "@/lib/logger";
import { trackAIUsage } from "@/lib/services/ai-usage-tracker";
import { DEFAULT_AGENT_MODEL, getAgentClient } from "./client";
import type { AgentContext, AgentDef, AgentRunResult, AgentTool, AgentTrace } from "./types";
import { pickTools, toolToAnthropicSpec } from "./tools/registry";
import { readMemoryAsPrompt } from "./memory/reader";

type MessageParam = Anthropic.MessageParam;
type ContentBlockParam = Anthropic.ContentBlockParam;
type ToolUseBlock = Anthropic.ToolUseBlock;
type Message = Anthropic.Message;

/**
 * Run an agent to completion (non-streaming). Returns the final assistant text
 * plus a trace for /ops debugging.
 *
 * The loop:
 *   1. Build messages (initial user prompt or supplied history).
 *   2. Call the model with the tool whitelist.
 *   3. If stop_reason is "tool_use", run each tool_use block in parallel,
 *      append the assistant message + a single user message with tool_result
 *      blocks, and repeat. Otherwise return the text.
 *   4. Cap loop at agent.maxTurns (default 8) to prevent runaway agents.
 *
 * Tool execution is wrapped in try/catch — errors are reported to the model
 * via tool_result.is_error so it can decide whether to retry or apologize.
 */
export async function runAgent(opts: {
  agent: AgentDef;
  ctx: AgentContext;
  toolRegistry: Map<string, AgentTool>;
  /// Either a one-shot prompt string OR a full message history (for tutor
  /// chat where prior turns matter).
  input: string | MessageParam[];
}): Promise<AgentRunResult> {
  const { agent, ctx, toolRegistry, input } = opts;
  const client = getAgentClient();
  const tools = pickTools(toolRegistry, agent.toolNames);
  const toolByName = new Map(tools.map((t) => [t.name, t]));
  const toolSpecs = tools.map(toolToAnthropicSpec);

  const memoryBlock = agent.memoryReadTypes.length
    ? await readMemoryAsPrompt({
        studentId: ctx.studentId,
        courseId: ctx.courseId,
        types: agent.memoryReadTypes,
      })
    : "";
  const system = memoryBlock
    ? `${agent.systemPrompt}\n\n## What you know about this student\n${memoryBlock}`
    : agent.systemPrompt;

  const messages: MessageParam[] =
    typeof input === "string" ? [{ role: "user", content: input }] : [...input];

  const trace: AgentTrace = {
    agentId: agent.id,
    startedAt: new Date().toISOString(),
    completedAt: "",
    turns: 0,
    toolCalls: [],
    inputTokens: 0,
    outputTokens: 0,
    stopReason: null,
  };

  const maxTurns = agent.maxTurns ?? 8;
  const model = agent.model ?? DEFAULT_AGENT_MODEL;
  const maxTokens = agent.maxTokens ?? 4096;

  let finalText = "";
  for (let turn = 0; turn < maxTurns; turn += 1) {
    trace.turns = turn + 1;
    let response: Message;
    try {
      response = await client.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        tools: toolSpecs.length ? toolSpecs : undefined,
        messages,
      });
    } catch (err) {
      logger.error("Agent model call failed", { agentId: agent.id, turn, error: err instanceof Error ? err.message : String(err) });
      throw err;
    }

    trace.inputTokens += response.usage?.input_tokens ?? 0;
    trace.outputTokens += response.usage?.output_tokens ?? 0;
    trace.stopReason = response.stop_reason ?? null;

    if (response.stop_reason !== "tool_use") {
      finalText = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      break;
    }

    // Tool-use turn: assistant message contains tool_use blocks; we must reply
    // with a single user message containing one tool_result per tool_use.
    messages.push({ role: "assistant", content: response.content });

    const toolUseBlocks = response.content.filter(
      (b): b is ToolUseBlock => b.type === "tool_use",
    );

    const toolResults = await Promise.all(
      toolUseBlocks.map(async (block) => {
        const startedAt = Date.now();
        const tool = toolByName.get(block.name);
        if (!tool) {
          trace.toolCalls.push({ name: block.name, args: block.input, durationMs: 0, isError: true });
          return {
            type: "tool_result" as const,
            tool_use_id: block.id,
            content: `Tool not available: ${block.name}`,
            is_error: true,
          };
        }
        try {
          const parsed = tool.schema.parse(block.input);
          const result = await tool.execute(parsed, ctx);
          trace.toolCalls.push({ name: block.name, args: block.input, durationMs: Date.now() - startedAt, isError: false });
          return {
            type: "tool_result" as const,
            tool_use_id: block.id,
            content: JSON.stringify(result),
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          logger.warn("Agent tool call failed", { agentId: agent.id, tool: block.name, error: message });
          trace.toolCalls.push({ name: block.name, args: block.input, durationMs: Date.now() - startedAt, isError: true });
          return {
            type: "tool_result" as const,
            tool_use_id: block.id,
            content: `Error: ${message}`,
            is_error: true,
          };
        }
      }),
    );

    messages.push({ role: "user", content: toolResults as ContentBlockParam[] });
  }

  trace.completedAt = new Date().toISOString();

  // Fire-and-forget /ops/ai-spend attribution.
  void trackAIUsage({
    provider: "anthropic",
    model,
    inputTokens: trace.inputTokens,
    outputTokens: trace.outputTokens,
    feature: `agent:${agent.id}`,
    userId: ctx.studentId,
    universityId: ctx.universityId ?? undefined,
    courseId: ctx.courseId ?? undefined,
    latencyMs: Date.parse(trace.completedAt) - Date.parse(trace.startedAt),
    success: !!finalText,
  });

  return { text: finalText, trace };
}
