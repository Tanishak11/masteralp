/**
 * Phase 15 — Universal Skill Graph daily cron.
 *
 * Steps each run:
 *   1. backfillBorderlineLinks() — re-cosine review-queue links and
 *      promote any that crossed AUTO_LINK_THRESHOLD.
 *   2. recomputeAllUniversalRollups() — recompute every student's
 *      UniversalKnowledgeState rows from their per-course KnowledgeState
 *      contributions.
 *
 * Returns a summary suitable for /ops dashboards. Auth via Bearer
 * CRON_SECRET (the standard cron pattern from src/lib/cron-auth.ts).
 *
 * Telemetry: writes one `UNIVERSAL_ROLLUP_RECOMPUTED` LearningEvent per
 * run with the totals.
 *
 * The one-time bootstrap (DBSCAN over every existing Concept) is *not*
 * called from this cron — it's an operational op-follow-up run via
 * `bootstrapUniversalConceptsFromExisting()` from a one-shot script /
 * REPL. The cron stays cheap so it can run daily without surprises.
 */

import { cronHandler } from "@/lib/cron-auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { recomputeAllUniversalRollups } from "@/lib/services/universal-skill-graph";
import { backfillBorderlineLinks } from "@/lib/services/universal-skill-linker";

export const dynamic = "force-dynamic";
// Generous timeout — re-embedding all queue items + walking every
// student's KnowledgeStates can take a few minutes on bigger corpora.
export const maxDuration = 300;

const SYSTEM_CRON_USER_ID = "system:universal-skill-graph-cron";

const handler = cronHandler("universal-skill-graph", async () => {
  const backfillSummary = await backfillBorderlineLinks();
  const rollupSummary = await recomputeAllUniversalRollups();

  try {
    await db.learningEvent.create({
      data: {
        type: "UNIVERSAL_ROLLUP_RECOMPUTED",
        userId: SYSTEM_CRON_USER_ID,
        payload: JSON.parse(
          JSON.stringify({
            backfill: backfillSummary,
            rollup: rollupSummary,
          }),
        ),
      },
    });
  } catch (err) {
    logger.warn("universal-skill-graph cron: telemetry event failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return {
    backfill: backfillSummary,
    rollup: rollupSummary,
  };
});

export { handler as GET, handler as POST };
