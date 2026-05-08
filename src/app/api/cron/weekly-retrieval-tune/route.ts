import { cronHandler } from "@/lib/cron-auth";
import { optimizeRetrievalWeights } from "@/lib/eval/optimizers/retrieval-weights";

export const dynamic = "force-dynamic";

/**
 * Phase 12 Pillar 2 — weekly retrieval-weight tuner.
 *
 * Vercel Cron schedules this Sunday 06:00 UTC (after Saturday's nightly
 * eval finishes). Runs Latin-Hypercube + best-of-N over alpha/beta/minSim
 * against the retrieval fixtures, persisting any candidate that beats
 * baseline. Promotion remains human-gated via /ops/learning-loop.
 *
 * Skips gracefully when no fixtures are seeded (returns trials=0).
 */
const handler = cronHandler("weekly-retrieval-tune", async () => {
  return await optimizeRetrievalWeights();
});

export { handler as GET, handler as POST };
