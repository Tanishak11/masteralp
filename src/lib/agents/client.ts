import OpenAI from "openai";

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
 * Default model for v2 agents. Pinned so a global model bump can't silently
 * change pilot behavior — bump intentionally and re-eval.
 */
export const DEFAULT_AGENT_MODEL = "gpt-4o";
