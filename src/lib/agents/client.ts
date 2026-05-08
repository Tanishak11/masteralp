import OpenAI from "openai";
import { getModalClient } from "./clients/modal-client";

/**
 * Singleton OpenAI client for Mastery Path v2 agents. Separate from
 * src/lib/ai/openai.ts (which serves v1 services) so we can swap models or
 * settings here without rippling into the pilot. Same env var: OPENAI_API_KEY.
 */

const globalForOpenAI = globalThis as unknown as { openaiAgent?: OpenAI };

export function getAgentClient(): OpenAI {
  if (!globalForOpenAI.openaiAgent) {
    globalForOpenAI.openaiAgent = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }
  return globalForOpenAI.openaiAgent;
}

/**
 * Phase 20 — model-name-keyed client routing. Returns the Modal-hosted
 * Atlas-Edu-LM client for any model whose name starts with `atlas-edu`;
 * everything else falls through to the OpenAI singleton. Both clients
 * speak the OpenAI Chat Completions API, so the orchestrator's tool-call
 * loop is agnostic to which one returned the response.
 */
export function getModelClient(modelName: string): OpenAI {
  if (modelName.startsWith("atlas-edu")) {
    return getModalClient();
  }
  return getAgentClient();
}

/**
 * Default model for v2 agents. Pinned so a global model bump can't silently
 * change pilot behavior — bump intentionally and re-eval.
 */
export const DEFAULT_AGENT_MODEL = "gpt-4o";
