import type Anthropic from "@anthropic-ai/sdk";
import { logger } from "@/lib/logger";
import { trackAIUsage } from "@/lib/services/ai-usage-tracker";
import { DEFAULT_AGENT_MODEL, getAgentClient } from "./client";
import type { AgentContext, AgentDef, AgentTool } from "./types";
import { pickTools, toolToAnthropicSpec } from "./tools/registry";
import { readMemoryAsPrompt } from "./memory/reader";
import { validateResponse, __extractFirstUserText } from "./guardrail";

type MessageParam = Anthropic.MessageParam;
type ContentBlockParam = Anthropic.ContentBlockParam;
type ToolUseBlock = Anthropic.ToolUseBlock;

export type StreamEvent =
  | { kind: "tool_start"; name: string }
  | { kind: "tool_end"; name: string; durationMs: number; isError: boolean }
  | { kind: "guardrail_start" }
  | { kind: "guardrail_end"; durationMs: number; ok: boolean }
  | { kind: "text"; delta: string }
  | { kind: "guardrail"; reason: string }
  | { kind: "done"; stopReason: string | null }
  | { kind: "error"; message: string };

/**
 * Streaming counterpart to runAgent. Yields incremental text deltas during the
 * model's final answer, plus marker events when tools are invoked so the UI can
 * show "Atlas is searching the materials…" between thinking and answering.
 *
 * Tool-use turns are NOT streamed token-by-token — only the final assistant
 * answer turn is streamed. Intermediate model output during tool turns is
 * usually internal reasoning ("I'll call retrieve_material now…") that adds
 * little value to surface in the chat.
 */
export async function* runAgentStream(opts: {
  agent: AgentDef;
  ctx: AgentContext;
  toolRegistry: Map<string, AgentTool>;
  input: string | MessageParam[];
}): AsyncGenerator<StreamEvent> {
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

  const maxTurns = agent.maxTurns ?? 8;
  const model = agent.model ?? DEFAULT_AGENT_MODEL;
  const maxTokens = agent.maxTokens ?? 4096;

  let inputTokens = 0;
  let outputTokens = 0;
  let stopReason: string | null = null;
  const startedAt = Date.now();

  try {
    for (let turn = 0; turn < maxTurns; turn += 1) {
      const stream = client.messages.stream({
        model,
        max_tokens: maxTokens,
        system,
        tools: toolSpecs.length ? toolSpecs : undefined,
        messages,
      });

      // Buffer text deltas in case this turn turns out to be a tool-use turn —
      // we don't want to leak partial reasoning to the UI before the tool runs.
      let textBuffer = "";
      let sawToolUse = false;

      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          textBuffer += event.delta.text;
        } else if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
          sawToolUse = true;
        }
      }

      const finalMessage = await stream.finalMessage();
      inputTokens += finalMessage.usage?.input_tokens ?? 0;
      outputTokens += finalMessage.usage?.output_tokens ?? 0;
      stopReason = finalMessage.stop_reason ?? null;

      if (finalMessage.stop_reason !== "tool_use") {
        // This was the final answer turn — flush text we buffered as a single
        // delta. (We don't stream char-by-char here because we couldn't know
        // mid-stream whether it would become a tool turn.)
        if (textBuffer) {
          yield { kind: "guardrail_start" };
          const guardrailStartedAt = Date.now();
          const verdict = await validateResponse({
            agentId: agent.id,
            question: __extractFirstUserText(input),
            draft: textBuffer,
          });
          yield {
            kind: "guardrail_end",
            durationMs: Date.now() - guardrailStartedAt,
            ok: verdict.ok,
          };
          if (verdict.ok) {
            yield { kind: "text", delta: textBuffer };
          } else {
            yield { kind: "guardrail", reason: verdict.reason };
            yield { kind: "text", delta: verdict.redacted };
          }
        }
        break;
      }

      // Tool-use turn: don't surface the reasoning text. Run tools, append, loop.
      messages.push({ role: "assistant", content: finalMessage.content });

      const toolUseBlocks = finalMessage.content.filter(
        (b): b is ToolUseBlock => b.type === "tool_use",
      );

      const toolResults: ContentBlockParam[] = [];
      for (const block of toolUseBlocks) {
        yield { kind: "tool_start", name: block.name };
        const startedAtTool = Date.now();
        const tool = toolByName.get(block.name);
        if (!tool) {
          yield { kind: "tool_end", name: block.name, durationMs: 0, isError: true };
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: `Tool not available: ${block.name}`,
            is_error: true,
          });
          continue;
        }
        try {
          const parsed = tool.schema.parse(block.input);
          const result = await tool.execute(parsed, ctx);
          yield { kind: "tool_end", name: block.name, durationMs: Date.now() - startedAtTool, isError: false };
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: JSON.stringify(result),
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          logger.warn("Stream tool call failed", { agentId: agent.id, tool: block.name, error: message });
          yield { kind: "tool_end", name: block.name, durationMs: Date.now() - startedAtTool, isError: true };
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: `Error: ${message}`,
            is_error: true,
          });
        }
      }

      messages.push({ role: "user", content: toolResults });
      void sawToolUse;
    }

    yield { kind: "done", stopReason };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Stream agent failed", { agentId: agent.id, error: message });
    yield { kind: "error", message };
  } finally {
    void trackAIUsage({
      provider: "anthropic",
      model,
      inputTokens,
      outputTokens,
      feature: `agent:${agent.id}`,
      userId: ctx.studentId,
      universityId: ctx.universityId ?? undefined,
      courseId: ctx.courseId ?? undefined,
      latencyMs: Date.now() - startedAt,
      success: stopReason === "end_turn",
    });
  }
}
