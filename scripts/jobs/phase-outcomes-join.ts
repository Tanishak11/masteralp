/**
 * Phase 12c — ad-hoc 24h outcome joiner.
 *
 * Wraps `joinPhaseDecisionOutcomes` so the same logic the Vercel cron
 * runs can be triggered manually (after seeding test decisions, or to
 * backfill in dev). Production scheduling lives in `vercel.json` against
 * `/api/cron/phase-outcomes-join`.
 *
 * Run: `pnpm tsx scripts/jobs/phase-outcomes-join.ts`
 */

import { joinPhaseDecisionOutcomes } from "../../src/lib/services/phase-outcomes";

async function main(): Promise<number> {
  const t0 = Date.now();
  const summary = await joinPhaseDecisionOutcomes();
  console.log(
    `[phase-outcomes-join] scanned=${summary.scanned} joined=${summary.joined} failed=${summary.failed} ms=${Date.now() - t0}`,
  );
  return summary.failed > 0 ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code));
}
