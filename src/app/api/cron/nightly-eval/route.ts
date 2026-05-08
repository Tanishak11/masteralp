import { cronHandler } from "@/lib/cron-auth";
import { runNightlyEval } from "@/lib/eval/nightly";

export const dynamic = "force-dynamic";

/**
 * Phase 12 Pillar 1 — nightly prompt-optimization cron.
 *
 * Vercel Cron schedules this at 05:00 UTC (after IRT/BKT/coverage at 04:00–04:45).
 * For each scored council agent: re-scores the incumbent prompt against the
 * full fixture set, then runs the optimizer cycle. Generated PromptCandidate
 * rows wait for human promotion via /ops/learning-loop.
 */
const handler = cronHandler("nightly-eval", async () => {
  return await runNightlyEval();
});

export { handler as GET, handler as POST };
