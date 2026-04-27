import { z } from "zod/v4";
import type OpenAI from "openai";
import type { AgentTool } from "../types";

/**
 * Helper to define a tool with type-safe args. Returns AgentTool ready for
 * the orchestrator's registry.
 */
export function defineTool<Schema extends z.ZodType>(
  name: string,
  description: string,
  schema: Schema,
  execute: AgentTool<Schema>["execute"],
): AgentTool<Schema> {
  return { name, description, schema, execute };
}

/**
 * Convert a tool's Zod schema to the OpenAI Chat Completions function-tool
 * spec. OpenAI requires `parameters` to be a JSON Schema object — Zod v4's
 * `z.toJSONSchema()` returns exactly that.
 */
export function toolToOpenAISpec(tool: AgentTool): OpenAI.Chat.Completions.ChatCompletionTool {
  const jsonSchema = z.toJSONSchema(tool.schema, {
    target: "draft-2020-12",
    io: "input",
  }) as Record<string, unknown>;
  delete jsonSchema.$schema;
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: jsonSchema,
    },
  };
}

/**
 * Look up a tool by name from a registry. Throws if missing — agents should
 * only see tools they're whitelisted for, so a missing tool means a logic
 * error in the agent definition.
 */
export function pickTools(
  registry: Map<string, AgentTool>,
  names: readonly string[],
): AgentTool[] {
  return names.map((name) => {
    const t = registry.get(name);
    if (!t) throw new Error(`Tool not registered: ${name}`);
    return t;
  });
}
