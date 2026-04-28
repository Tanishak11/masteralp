import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import {
  metaPrompterAgent,
  type MetaPrompterInput,
} from "@/lib/agents/definitions/council";
import type { AgentContext } from "@/lib/agents/types";
import { loadFixtures } from "../fixtures";
import {
  buildEvalToolRegistry,
  getCouncilAgent,
  runEvalSet,
} from "../runner";

// ───────────────────────────────────────────────────────────────────────────
//  Phase 12 Pillar 1 — Prompt-optimization cycle.
//
//  Once per nightly cron pass, per scored agent:
//    1. Pull the last 24h of failing eval_runs rows. Skip if <2 failures.
//    2. Read the incumbent system prompt (active PromptCandidate or, if
//       none, the agent's source-code .systemPrompt).
//    3. Replay each failing fixture against the incumbent to capture the
//       observed output the meta-prompter should fix.
//    4. Call the meta-prompter with the bundle to emit K candidates.
//    5. Score each candidate against the full fixture set, averaged over
//       reEvalCount replays to suppress LLM stochastic noise.
//    6. Persist a PromptCandidate row per candidate. Promotion is human-
//       gated; the dashboard surfaces rows where evalScore beats incumbent
//       (or ties on score AND beats by ≥5% on cost).
//
//  Costs are bounded: K=3 candidates × 3 re-eval × ~10 fixtures = 90 heavy-
//  tier calls per agent per night. With 3 scored agents that's ~270 calls/night
//  — comfortably within the eval budget.
// ───────────────────────────────────────────────────────────────────────────

export type OptimizePromptResult = {
  generated: number;
  /// Candidates that beat the incumbent on first scoring (passRate strictly
  /// greater, OR equal AND avgCostUsd ≤ 95% of incumbent).
  ready: number;
};

export type OptimizePromptOptions = {
  agentId: string;
  candidatesPerCycle?: number;     // default 3
  failingFixtureLimit?: number;    // default 5
  reEvalCount?: number;            // default 3
};

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export async function optimizePromptForAgent(
  opts: OptimizePromptOptions,
): Promise<OptimizePromptResult> {
  const k = opts.candidatesPerCycle ?? 3;
  const failingLimit = opts.failingFixtureLimit ?? 5;
  const reEvalCount = Math.max(1, opts.reEvalCount ?? 3);

  const agent = getCouncilAgent(opts.agentId);
  if (!agent) {
    throw new Error(`optimizePromptForAgent: unknown agent "${opts.agentId}"`);
  }

  // 1) Failing eval_runs rows in the recent window.
  const since = new Date(Date.now() - TWENTY_FOUR_HOURS_MS);
  const failureRows = await db.evalRun.findMany({
    where: { agentId: opts.agentId, passed: false, scoredAt: { gt: since } },
    orderBy: { scoredAt: "desc" },
    take: failingLimit,
    select: { fixtureName: true, failures: true },
  });
  if (failureRows.length < 2) {
    logger.info("optimizePromptForAgent: insufficient failures, skipping", {
      agentId: opts.agentId,
      observed: failureRows.length,
    });
    return { generated: 0, ready: 0 };
  }

  // 2) Incumbent prompt + score baseline.
  const incumbent = await db.promptCandidate.findFirst({
    where: { agentId: opts.agentId, promotedAt: { not: null }, retiredAt: null },
    orderBy: { promotedAt: "desc" },
    select: { id: true, systemPrompt: true, evalScore: true, evalCostUsd: true },
  });
  const incumbentPrompt = incumbent?.systemPrompt ?? agent.systemPrompt;
  const incumbentScore = incumbent?.evalScore ?? 0;
  const incumbentCost = incumbent?.evalCostUsd ? Number(incumbent.evalCostUsd) : null;

  // 3) Replay failing fixtures to capture current observed output.
  const allFixtures = loadFixtures(opts.agentId);
  if (allFixtures.length === 0) {
    logger.warn("optimizePromptForAgent: no fixtures on disk", {
      agentId: opts.agentId,
    });
    return { generated: 0, ready: 0 };
  }
  const byName = new Map(allFixtures.map((f) => [f.name, f]));
  const stubRegistry = buildEvalToolRegistry();
  const evalCtx: AgentContext = {
    studentId: `eval-meta-${opts.agentId}`,
    courseId: `eval-course-${opts.agentId}`,
    universityId: null,
  };

  const transcripts: MetaPrompterInput["failingFixtures"] = [];
  for (const row of failureRows) {
    const fx = byName.get(row.fixtureName);
    if (!fx) continue;
    let observedOutput: unknown;
    try {
      const r = await councilCall({
        agent,
        ctx: evalCtx,
        input: fx.input as never,
        registry: stubRegistry,
        systemPromptOverride: incumbentPrompt,
        promptVersion: "incumbent-replay",
      });
      observedOutput = r.output;
    } catch (err) {
      observedOutput = {
        _replayError: err instanceof Error ? err.message : String(err),
      };
    }
    transcripts.push({
      fixtureName: fx.name,
      failures: Array.isArray(row.failures) ? (row.failures as string[]) : [],
      inputJson: clipJson(fx.input, 4000),
      observedOutputJson: clipJson(observedOutput, 4000),
      expectedSummary: clipJson(fx.expected, 1000),
    });
    if (transcripts.length >= 8) break; // meta-prompter input cap
  }
  if (transcripts.length < 2) {
    logger.info("optimizePromptForAgent: too few replayable transcripts", {
      agentId: opts.agentId,
      transcripts: transcripts.length,
    });
    return { generated: 0, ready: 0 };
  }

  // 4) Meta-prompter generates K candidate prompts.
  const metaInput: MetaPrompterInput = {
    targetAgentId: opts.agentId,
    targetAgentRole: agent.role,
    currentSystemPrompt: incumbentPrompt,
    outputSchemaShape: describeOutputSchema(agent.outputSchema),
    failingFixtures: transcripts,
    k,
  };
  let candidates: { systemPrompt: string; rationale: string; targetedFailures: string[] }[];
  try {
    const meta = await councilCall({
      agent: metaPrompterAgent,
      ctx: evalCtx,
      input: metaInput,
    });
    candidates = meta.output.candidates;
  } catch (err) {
    logger.error("optimizePromptForAgent: meta-prompter call failed", {
      agentId: opts.agentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { generated: 0, ready: 0 };
  }

  // 5+6) Score each candidate against the full fixture set, persist row.
  let generated = 0;
  let ready = 0;
  for (const candidate of candidates) {
    const baseId = `meta-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const replayPasses: number[] = [];
    const replayCosts: number[] = [];
    let lastSetId = baseId;
    for (let i = 0; i < reEvalCount; i++) {
      const setId = `${baseId}-r${i}`;
      const isLast = i === reEvalCount - 1;
      const r = await runEvalSet({
        agentId: opts.agentId,
        fixtures: allFixtures,
        systemPromptOverride: candidate.systemPrompt,
        promptVersion: setId,
        evalRunSetId: setId,
        registry: stubRegistry,
        // Persist only the last replay so eval_runs isn't N× polluted.
        persist: isLast,
      });
      replayPasses.push(r.passRate);
      replayCosts.push(r.avgCostUsd);
      lastSetId = setId;
    }
    const avgPass = avg(replayPasses);
    const avgCost = avg(replayCosts);

    const created = await db.promptCandidate.create({
      data: {
        agentId: opts.agentId,
        parentVersionId: incumbent?.id ?? null,
        systemPrompt: candidate.systemPrompt,
        rationale: candidate.rationale,
        generatedByAgent: "meta-prompter",
        evalScore: avgPass,
        evalCostUsd: avgCost,
        evalRunSetId: lastSetId,
      },
    });
    generated += 1;

    const beatsScore = avgPass > incumbentScore;
    const tiesScore = avgPass === incumbentScore;
    const cheaperByMargin = incumbentCost === null || avgCost <= incumbentCost * 0.95;
    if (beatsScore || (tiesScore && cheaperByMargin)) ready += 1;

    logger.info("optimizePromptForAgent: candidate scored", {
      agentId: opts.agentId,
      candidateId: created.id,
      avgPass,
      avgCost,
      incumbentScore,
      beatsScore,
    });
  }

  return { generated, ready };
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function clipJson(v: unknown, maxLen: number): string {
  try {
    const s = JSON.stringify(v);
    return s.length > maxLen ? s.slice(0, maxLen) + "…" : s;
  } catch {
    return String(v).slice(0, maxLen);
  }
}

function avg(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/**
 * Cheap human-readable description of a Zod schema's shape. Not a
 * complete printer — just enough hints for the meta-prompter to keep
 * field names + obvious constraints intact.
 */
function describeOutputSchema(schema: { _def?: unknown }): string {
  try {
    return JSON.stringify(
      schema._def,
      (_k, v) => (typeof v === "function" ? "[fn]" : v),
      2,
    ).slice(0, 4000);
  } catch {
    return "(opaque)";
  }
}
