/**
 * Phase 9 — ad-hoc IRT calibrator.
 *
 * Wraps `runNightlyIRTCalibrate` so the same logic the Vercel cron runs
 * can be triggered manually (e.g. after a content import). Production
 * scheduling lives in `vercel.json` against `/api/cron/irt-calibrate`.
 *
 * Run: `pnpm tsx scripts/jobs/nightly-irt-calibrate.ts`
 */

import { runNightlyIRTCalibrate } from "../../src/lib/services/irt-fit";

async function main(): Promise<number> {
  const summary = await runNightlyIRTCalibrate();
  console.log(
    `[irt-calibrate] considered=${summary.questionsConsidered} calibrated=${summary.questionsCalibrated} belowFloor=${summary.questionsBelowFloor} failed=${summary.failed} ms=${summary.durationMs}`,
  );
  return summary.failed > 0 ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code));
}
