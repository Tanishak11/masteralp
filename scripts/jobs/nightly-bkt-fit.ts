/**
 * Phase 8 — ad-hoc BKT cohort-fit runner.
 *
 * Wraps `runNightlyBKTFit` so the same logic the Vercel cron runs can be
 * triggered manually (e.g. after a content import, or to recalibrate
 * during dev). Production scheduling lives in `vercel.json` against
 * `/api/cron/bkt-fit`.
 *
 * Run: `pnpm tsx scripts/jobs/nightly-bkt-fit.ts`
 */

import { runNightlyBKTFit } from "../../src/lib/services/bkt-fit";

async function main(): Promise<number> {
  const started = Date.now();
  const summary = await runNightlyBKTFit();
  console.log(
    `[bkt-fit] considered=${summary.cohortsConsidered} fit=${summary.cohortsFit} belowFloor=${summary.cohortsBelowFloor} totalResponses=${summary.totalResponses} failed=${summary.failed} ms=${Date.now() - started}`,
  );
  return summary.failed > 0 ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code));
}
