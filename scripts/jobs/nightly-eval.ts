/**
 * Phase 12 — ad-hoc nightly-eval runner.
 *
 * Wraps `runNightlyEval` so the same logic the Vercel cron runs can be
 * triggered manually (e.g. after seeding new fixtures, or when verifying
 * the harness end-to-end). Production scheduling lives in `vercel.json`
 * against `/api/cron/nightly-eval`.
 *
 * Run: `pnpm tsx scripts/jobs/nightly-eval.ts`
 *      `pnpm tsx scripts/jobs/nightly-eval.ts --agents=verifier,strategist`
 */

import { runNightlyEval } from "../../src/lib/eval/nightly";

function parseArgs(argv: string[]): { agentIds?: string[] } {
  for (const a of argv) {
    const m = a.match(/^--agents=(.+)$/);
    if (m) {
      return { agentIds: m[1].split(",").map((s) => s.trim()).filter(Boolean) };
    }
  }
  return {};
}

async function main(): Promise<number> {
  const t0 = Date.now();
  const summary = await runNightlyEval(parseArgs(process.argv.slice(2)));
  let anyError = false;
  for (const [agentId, s] of Object.entries(summary)) {
    if (s.error) {
      anyError = true;
      console.error(
        `✗ ${agentId.padEnd(14)} ERROR: ${s.error}`,
      );
      continue;
    }
    console.log(
      `✓ ${agentId.padEnd(14)} fixtures=${s.fixtures} pass=${(s.incumbentPassRate * 100).toFixed(1)}% cost=$${s.incumbentAvgCostUsd.toFixed(4)}/call generated=${s.candidatesGenerated} ready=${s.candidatesReady}`,
    );
  }
  console.log(`\n[nightly-eval] done in ${Date.now() - t0}ms`);
  return anyError ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code));
}
