import type OpenAI from "openai";
import { logger } from "@/lib/logger";
import { trackAIUsage } from "@/lib/services/ai-usage-tracker";
import { DEFAULT_AGENT_MODEL, getModelClient } from "./client";
import type { AgentContext, AgentDef, AgentTool, ChatMessageInput } from "./types";
import { pickTools, toolToOpenAISpec } from "./tools/registry";
import { readMemoryAsPrompt } from "./memory/reader";
import { validateResponse, __extractFirstUserText } from "./guardrail";

type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;
type FunctionToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

/**
 * One source pulled into the conversation by retrieve_material. Surfaced as
 * an event so the chat UI can render citation pills next to the assistant's
 * answer; persisted alongside the assistant message so pills survive reload.
 */
export type StreamCitation = {
  chunkId: string;
  materialTitle: string;
  sectionTitle: string | null;
  pageNumber: number | null;
};

/**
 * One artifact (study guide, quiz, …) created by an artifact-creation tool.
 * The chat UI renders these as ArtifactCards inline in the assistant
 * bubble that emitted them. The full structured payload is also persisted
 * on the assistant TutorMessage so the card survives reload without
 * regenerating.
 */
export type StreamArtifact = {
  kind: "guide" | "quiz";
  /// Stable ID assigned per emission — currently a uuid from the tool
  /// result. Lets the UI key cards across rehydration / re-renders.
  id: string;
  title: string;
  /// One-line preview shown when the card is collapsed.
  preview: string;
  /// Full structured payload (Guide or Quiz shape). The UI casts based
  /// on `kind`. Stored verbatim to TutorMessage.content.artifact.payload.
  payload: unknown;
};

export type StreamEvent =
  | { kind: "tool_start"; name: string }
  | { kind: "tool_end"; name: string; durationMs: number; isError: boolean }
  | { kind: "citations"; sources: StreamCitation[] }
  | { kind: "artifact"; artifact: StreamArtifact }
  | { kind: "guardrail_start" }
  | { kind: "guardrail_end"; durationMs: number; ok: boolean }
  | { kind: "text"; delta: string }
  | { kind: "guardrail"; reason: string }
  | { kind: "done"; stopReason: string | null }
  | { kind: "error"; message: string };

function extractCitations(toolName: string, result: unknown): StreamCitation[] {
  if (toolName !== "retrieve_material") return [];
  if (!result || typeof result !== "object") return [];
  const chunks = (result as { chunks?: unknown }).chunks;
  if (!Array.isArray(chunks)) return [];
  return chunks
    .map((c): StreamCitation | null => {
      if (!c || typeof c !== "object") return null;
      const r = c as Record<string, unknown>;
      if (typeof r.id !== "string" || typeof r.materialTitle !== "string") return null;
      return {
        chunkId: r.id,
        materialTitle: r.materialTitle,
        sectionTitle: typeof r.sectionTitle === "string" ? r.sectionTitle : null,
        pageNumber: typeof r.pageNumber === "number" ? r.pageNumber : null,
      };
    })
    .filter((c): c is StreamCitation => c !== null);
}

/**
 * Pull a StreamArtifact out of an artifact-creation tool's result. Returns
 * null for tools that don't produce artifacts or for error / disambiguation
 * results (the agent will still see those in its tool_result message and
 * decide what to do — e.g. ask a clarifying question).
 */
function extractArtifact(toolName: string, result: unknown): StreamArtifact | null {
  if (toolName !== "create_study_guide" && toolName !== "create_quiz") return null;
  if (!result || typeof result !== "object") return null;
  const r = result as Record<string, unknown>;
  if (r.ok !== true || !r.artifact || typeof r.artifact !== "object") return null;
  const a = r.artifact as Record<string, unknown>;
  if (typeof a.title !== "string" || typeof a.preview !== "string") return null;
  if (a.kind !== "guide" && a.kind !== "quiz") return null;
  return {
    kind: a.kind,
    id:
      typeof a.id === "string" && a.id.length > 0
        ? a.id
        : // Fall back to a synthetic ID: the orchestrator doesn't have
          // crypto.randomUUID() guaranteed in every runtime, so use the
          // tool name + timestamp. Collisions don't matter — this is
          // only used as a React key.
          `${toolName}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: a.title,
    preview: a.preview,
    payload: a.payload,
  };
}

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
  input: string | ChatMessageInput[];
  /// Optional extra block appended to the system prompt after the memory
  /// block. Used by the tutor route to inject the student's current path
  /// plan + weakest concepts so every turn is anchored to the same plan
  /// they're looking at on /today.
  extraSystemContext?: string;
}): AsyncGenerator<StreamEvent> {
  const { agent, ctx, toolRegistry, input, extraSystemContext } = opts;
  const tools = pickTools(toolRegistry, agent.toolNames);
  const toolByName = new Map(tools.map((t) => [t.name, t]));
  const toolSpecs = tools.map(toolToOpenAISpec);

  const memoryBlock = agent.memoryReadTypes.length
    ? await readMemoryAsPrompt({
        studentId: ctx.studentId,
        courseId: ctx.courseId,
        types: agent.memoryReadTypes,
      })
    : "";
  const memorySection = memoryBlock
    ? `\n\n## What you know about this student\n${memoryBlock}`
    : "";
  const contextSection = extraSystemContext
    ? `\n\n## Student Context\n${extraSystemContext}`
    : "";
  const system = `${agent.systemPrompt}${memorySection}${contextSection}`;

  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...(typeof input === "string"
      ? [{ role: "user" as const, content: input }]
      : input.map((m) => ({ role: m.role, content: m.content }))),
  ];

  const maxTurns = agent.maxTurns ?? 8;
  const model = agent.model ?? DEFAULT_AGENT_MODEL;
  const maxTokens = agent.maxTokens ?? 4096;
  const client = getModelClient(model);

  let inputTokens = 0;
  let outputTokens = 0;
  let stopReason: string | null = null;
  const startedAt = Date.now();

  try {
    for (let turn = 0; turn < maxTurns; turn += 1) {
      const stream = await client.chat.completions.create({
        model,
        max_tokens: maxTokens,
        messages,
        tools: toolSpecs.length ? toolSpecs : undefined,
        stream: true,
        stream_options: { include_usage: true },
      });

      // Buffer text deltas in case this turn turns out to be a tool-use turn —
      // we don't want to leak partial reasoning to the UI before the tool runs.
      let textBuffer = "";
      // OpenAI streams tool_calls as partial deltas keyed by index. We need to
      // accumulate id, function.name, and function.arguments across chunks.
      const toolCallAccumulator = new Map<number, { id: string; name: string; arguments: string }>();
      let finishReason: string | null = null;

      for await (const event of stream) {
        const choice = event.choices?.[0];
        if (event.usage) {
          inputTokens += event.usage.prompt_tokens ?? 0;
          outputTokens += event.usage.completion_tokens ?? 0;
        }
        if (!choice) continue;
        if (choice.finish_reason) {
          finishReason = choice.finish_reason;
        }
        const delta = choice.delta;
        if (!delta) continue;
        if (delta.content) {
          textBuffer += delta.content;
        }
        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            const acc = toolCallAccumulator.get(idx) ?? { id: "", name: "", arguments: "" };
            if (tc.id) acc.id = tc.id;
            if (tc.function?.name) acc.name += tc.function.name;
            if (tc.function?.arguments) acc.arguments += tc.function.arguments;
            toolCallAccumulator.set(idx, acc);
          }
        }
      }

      stopReason = finishReason;

      const toolCalls: FunctionToolCall[] = Array.from(toolCallAccumulator.entries())
        .sort(([a], [b]) => a - b)
        .map(([, acc]) => ({
          id: acc.id,
          type: "function" as const,
          function: { name: acc.name, arguments: acc.arguments },
        }));

      if (finishReason !== "tool_calls" || toolCalls.length === 0) {
        // Final answer turn — flush text we buffered as a single delta after
        // the guardrail. (We don't stream char-by-char here because we couldn't
        // know mid-stream whether it would become a tool turn.)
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

      // Tool-use turn: don't surface reasoning text. Append assistant message
      // with tool_calls + one tool message per call, then loop.
      messages.push({
        role: "assistant",
        content: textBuffer || "",
        tool_calls: toolCalls,
      });

      for (const call of toolCalls) {
        yield { kind: "tool_start", name: call.function.name };
        const startedAtTool = Date.now();
        const tool = toolByName.get(call.function.name);
        if (!tool) {
          yield { kind: "tool_end", name: call.function.name, durationMs: 0, isError: true };
          messages.push({ role: "tool", tool_call_id: call.id, content: `Tool not available: ${call.function.name}` });
          continue;
        }
        let parsedArgs: unknown;
        try {
          parsedArgs = call.function.arguments ? JSON.parse(call.function.arguments) : {};
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          yield { kind: "tool_end", name: call.function.name, durationMs: Date.now() - startedAtTool, isError: true };
          messages.push({ role: "tool", tool_call_id: call.id, content: `Error: tool arguments are not valid JSON (${message})` });
          continue;
        }
        try {
          const validated = tool.schema.parse(parsedArgs);
          const result = await tool.execute(validated, ctx);
          yield { kind: "tool_end", name: call.function.name, durationMs: Date.now() - startedAtTool, isError: false };
          const cites = extractCitations(call.function.name, result);
          if (cites.length > 0) {
            yield { kind: "citations", sources: cites };
          }
          const artifact = extractArtifact(call.function.name, result);
          if (artifact) {
            yield { kind: "artifact", artifact };
          }
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          logger.warn("Stream tool call failed", { agentId: agent.id, tool: call.function.name, error: message });
          yield { kind: "tool_end", name: call.function.name, durationMs: Date.now() - startedAtTool, isError: true };
          messages.push({ role: "tool", tool_call_id: call.id, content: `Error: ${message}` });
        }
      }
    }

    yield { kind: "done", stopReason };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Stream agent failed", { agentId: agent.id, error: message });
    yield { kind: "error", message };
  } finally {
    void trackAIUsage({
      provider: "openai",
      model,
      inputTokens,
      outputTokens,
      feature: `agent:${agent.id}`,
      userId: ctx.studentId,
      universityId: ctx.universityId ?? undefined,
      courseId: ctx.courseId ?? undefined,
      latencyMs: Date.now() - startedAt,
      success: stopReason === "stop",
    });
  }
}
