import Anthropic from "@anthropic-ai/sdk";

/**
 * Singleton Anthropic client for Mastery Path v2 agents. Separate from
 * src/lib/ai/anthropic.ts (which serves v1 services) so we can swap models or
 * settings here without rippling into the pilot. Same env var: ANTHROPIC_API_KEY.
 */

const globalForAnthropic = globalThis as unknown as { anthropicAgent?: Anthropic };

export function getAgentClient(): Anthropic {
  if (!globalForAnthropic.anthropicAgent) {
    globalForAnthropic.anthropicAgent = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    });
  }
  return globalForAnthropic.anthropicAgent;
}

/**
 * Default model for v2 agents. Pinned so a global model bump can't silently
 * change pilot behavior — bump intentionally and re-eval.
 */
export const DEFAULT_AGENT_MODEL = "claude-sonnet-4-6";
