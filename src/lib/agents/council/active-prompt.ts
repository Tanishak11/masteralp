import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

// ───────────────────────────────────────────────────────────────────────────
//  Active-prompt cache (Phase 12).
//
//  Production hot path: every councilCall(agent, ...) consults this cache
//  *before* falling back to the agent's source-code system prompt. Returns
//  the most recently promoted PromptCandidate (one per agentId at most —
//  enforced by the partial unique index in the migration) or null when no
//  promotion has happened yet.
//
//  60-second in-process TTL — promotions land within a minute on every node
//  without coordination. The /api/ops/learning-loop/[id]/promote endpoint
//  also calls invalidateActivePrompt(agentId) for a faster propagation when
//  the operator clicks Promote.
//
//  Failure mode: if the DB read throws, log and return null so the agent
//  falls back to its source-code prompt. Never cause a hot-path outage on a
//  prompt-cache miss.
// ───────────────────────────────────────────────────────────────────────────

const TTL_MS = 60_000;

type Entry = {
  at: number;
  prompt: { systemPrompt: string; promptVersion: string } | null;
};

const cache = new Map<string, Entry>();

export type ActivePromptHit = {
  systemPrompt: string;
  promptVersion: string;
};

export async function getActiveSystemPrompt(
  agentId: string,
): Promise<ActivePromptHit | null> {
  const hit = cache.get(agentId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.prompt;

  let prompt: ActivePromptHit | null = null;
  try {
    const row = await db.promptCandidate.findFirst({
      where: {
        agentId,
        promotedAt: { not: null },
        retiredAt: null,
      },
      orderBy: { promotedAt: "desc" },
      select: { id: true, systemPrompt: true },
    });
    if (row) {
      prompt = { systemPrompt: row.systemPrompt, promptVersion: row.id };
    }
  } catch (err) {
    logger.warn("active-prompt cache lookup failed; falling back to source prompt", {
      agentId,
      error: err instanceof Error ? err.message : String(err),
    });
    prompt = null;
  }

  cache.set(agentId, { at: Date.now(), prompt });
  return prompt;
}

/**
 * Force-invalidate the cached row for an agent. Called by the /ops promote
 * endpoint so the new prompt takes effect immediately rather than waiting
 * for the 60s TTL.
 */
export function invalidateActivePrompt(agentId: string): void {
  cache.delete(agentId);
}

/**
 * Test/debug helper — clears the entire cache. Should not be called from
 * production code paths.
 */
export function _clearActivePromptCache(): void {
  cache.clear();
}
