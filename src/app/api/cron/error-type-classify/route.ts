import { cronHandler } from "@/lib/cron-auth";
import { runErrorTypeClassifier } from "@/lib/services/misconception-detector";

export const dynamic = "force-dynamic";

/**
 * Phase 13 — hourly post-grading errorType classifier. Picks up to 500
 * unclassified incorrect AttemptResponse rows per run and writes
 * `errorType + errorTag + errorAnalyzedAt`. The Class Brain heatmap
 * consumes the per-(concept, errorType) frequency rollup.
 */
const handler = cronHandler("error-type-classify", async () => {
  return await runErrorTypeClassifier();
});

export { handler as GET, handler as POST };
