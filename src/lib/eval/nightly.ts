import { logger } from "@/lib/logger";
import { loadFixtures } from "./fixtures";
import { runEvalSet } from "./runner";
import { listScoredAgents } from "./scorer";
import { optimizePromptForAgent } from "./optimizers/prompt";

// ───────────────────────────────────────────────────────────────────────────
//  runNightlyEval — orchestrates Pillar 1 once per cron cycle.
//
//  Step 1 (per agent): re-score the incumbent prompt against the full
//  fixture set so eval_runs has fresh rows for /ops/learning-loop's
//  pass-rate-over-time chart.
//
//  Step 2 (per agent): if recent runs include ≥2 failures, run the
//  prompt-optimization cycle. Generated PromptCandidate rows wait for
//  human promotion in the dashboard.
//
//  Run from `scripts/jobs/nightly-eval.ts` for ad-hoc invocation, or via
//  `/api/cron/nightly-eval` on the Vercel cron at 05:00 UTC daily.
// ───────────────────────────────────────────────────────────────────────────

export type NightlyEvalSummary = Record<
  string,
  {
    fixtures: number;
    incumbentPassRate: number;
    incumbentAvgCostUsd: number;
    candidatesGenerated: number;
    candidatesReady: number;
    error?: string;
  }
>;

export async function runNightlyEval(opts?: {
  agentIds?: string[];
}): Promise<NightlyEvalSummary> {
  const targets = opts?.agentIds ?? listScoredAgents();
  const stamp = new Date().toISOString().slice(0, 10);
  const summary: NightlyEvalSummary = {};

  for (const agentId of targets) {
    try {
      const fixtures = loadFixtures(agentId);
      if (fixtures.length === 0) {
        summary[agentId] = {
          fixtures: 0,
          incumbentPassRate: 0,
          incumbentAvgCostUsd: 0,
          candidatesGenerated: 0,
          candidatesReady: 0,
          error: "no fixtures on disk",
        };
        continue;
      }

      // (1) Incumbent baseline.
      const incumbentSetId = `nightly-${stamp}-${agentId}-incumbent`;
      const incumbent = await runEvalSet({
        agentId,
        fixtures,
        evalRunSetId: incumbentSetId,
        promptVersion: "incumbent",
        persist: true,
      });

      // (2) Optimizer cycle (no-op when failures < 2).
      const opt = await optimizePromptForAgent({ agentId });

      summary[agentId] = {
        fixtures: incumbent.n,
        incumbentPassRate: incumbent.passRate,
        incumbentAvgCostUsd: incumbent.avgCostUsd,
        candidatesGenerated: opt.generated,
        candidatesReady: opt.ready,
      };
    } catch (err) {
      logger.error("runNightlyEval: agent run failed", {
        agentId,
        error: err instanceof Error ? err.message : String(err),
      });
      summary[agentId] = {
        fixtures: 0,
        incumbentPassRate: 0,
        incumbentAvgCostUsd: 0,
        candidatesGenerated: 0,
        candidatesReady: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return summary;
}
