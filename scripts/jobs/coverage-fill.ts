/**
 * Phase 25 — ad-hoc coverage-map rebuild.
 *
 * Run: `pnpm tsx scripts/jobs/coverage-fill.ts`
 */

import { runNightlyCoverageFill } from "../../src/lib/services/coverage-fill";

async function main(): Promise<number> {
  const summary = await runNightlyCoverageFill();
  console.log(
    `[coverage-fill] courses=${summary.coursesRebuilt}/${summary.coursesConsidered} cells=${summary.totalFilledCells}/${summary.totalCells} gaps=${summary.totalGapCells} failed=${summary.failed} ms=${summary.durationMs}`,
  );
  return summary.failed > 0 ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code));
}
