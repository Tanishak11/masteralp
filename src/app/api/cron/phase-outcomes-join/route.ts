import { cronHandler } from "@/lib/cron-auth";
import { joinPhaseDecisionOutcomes } from "@/lib/services/phase-outcomes";

export const dynamic = "force-dynamic";

/**
 * Phase 12c — 24h outcome joiner.
 *
 * Vercel Cron schedules this at 05:15 UTC, after nightly-eval (05:00).
 * Patches each unjoined PhaseDecisionOutcome row whose decisionAt is
 * older than 24h with the observed outcome (attempts, mastery, follow-up
 * phases). Becomes the offline RL training corpus once enough data
 * accumulates.
 */
const handler = cronHandler("phase-outcomes-join", async () => {
  return await joinPhaseDecisionOutcomes();
});

export { handler as GET, handler as POST };
