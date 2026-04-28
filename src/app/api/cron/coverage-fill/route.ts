import { cronHandler } from "@/lib/cron-auth";
import { runNightlyCoverageFill } from "@/lib/services/coverage-fill";

export const dynamic = "force-dynamic";

/**
 * Phase 25 — nightly coverage-map rebuild. Runs at 04:45 UTC, after
 * IRT calibrate (04:00) and BKT fit (04:30) so the coverage map sees
 * tonight's question calibrations.
 */
const handler = cronHandler("coverage-fill", async () => {
  return await runNightlyCoverageFill();
});

export { handler as GET, handler as POST };
