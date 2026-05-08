import { cronHandler } from "@/lib/cron-auth";
import { runNightlyIRTCalibrate } from "@/lib/services/irt-fit";

export const dynamic = "force-dynamic";

/**
 * Phase 9 — nightly per-item IRT calibration. Vercel Cron at 04:00 UTC
 * (just before BKT-fit at 04:30; IRT depends on KnowledgeState.history
 * being current, so the order matters when both run on the same day).
 */
const handler = cronHandler("irt-calibrate", async () => {
  return await runNightlyIRTCalibrate();
});

export { handler as GET, handler as POST };
