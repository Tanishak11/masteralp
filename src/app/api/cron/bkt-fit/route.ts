import { cronHandler } from "@/lib/cron-auth";
import { runNightlyBKTFit } from "@/lib/services/bkt-fit";

export const dynamic = "force-dynamic";

/**
 * Phase 8 — nightly EM refit of cohort BKT params.
 *
 * Vercel Cron schedules this at 04:30 UTC. Each concept whose response
 * corpus crosses COHORT_FIT_MIN_RESPONSES is refit; below the floor, the
 * defaults still seed new KnowledgeState rows. Existing student rows are
 * never retroactively shifted — the fit only changes what *new* rows
 * pick up via `loadCohortParamsOrDefault`.
 */
const handler = cronHandler("bkt-fit", async () => {
  return await runNightlyBKTFit();
});

export { handler as GET, handler as POST };
