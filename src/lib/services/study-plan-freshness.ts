import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * Adaptive plan regeneration — staleness tracking.
 *
 * The Study Plan was historically generated once and never updated. This
 * module exposes lightweight hooks that mark plans as needing regeneration
 * when meaningful learning events happen, so the next time the student
 * opens their plan we can either:
 *
 *   (a) eagerly regenerate (expensive AI call) on the next view, or
 *   (b) show a banner "Your plan is being refreshed based on your latest
 *       activity" while a background job catches up.
 *
 * Until we add a proper `staleAt` column to StudyPlan, we piggyback on
 * `materialContext` JSON with a `_freshness` namespace. This is read-only
 * metadata; it doesn't break existing consumers.
 */

export type StaleReason =
  | "assessment_submitted"
  | "mission_completed"
  | "mastery_shifted"
  | "calibration_drifted"
  | "misconception_detected"
  | "manual";

interface FreshnessMarker {
  staleAt: string;
  reason: StaleReason;
  triggeredBy?: string; // optional id of the event that triggered staleness
}

interface MaterialContextLike {
  _freshness?: FreshnessMarker;
  [k: string]: unknown;
}

/**
 * Mark every active study plan for the given student (optionally narrowed
 * to a single course) as stale. Idempotent: if already marked stale with the
 * same reason in the last hour, this is a no-op.
 */
export async function markStudyPlansStaleForStudent(
  studentId: string,
  courseId: string | null,
  reason: StaleReason,
  triggeredBy?: string,
): Promise<{ updated: number }> {
  const where = {
    studentId,
    status: "ACTIVE" as const,
    ...(courseId ? { courseId } : {}),
  };

  const plans = await db.studyPlan.findMany({
    where,
    select: { id: true, materialContext: true },
  });

  if (plans.length === 0) return { updated: 0 };

  const now = new Date();
  const oneHourAgo = now.getTime() - 60 * 60 * 1000;

  let updatedCount = 0;
  for (const plan of plans) {
    const existing = (plan.materialContext as MaterialContextLike | null) ?? {};
    const existingMarker = existing._freshness;

    // Idempotency: if already stale with same reason in last hour, skip
    if (
      existingMarker &&
      existingMarker.reason === reason &&
      new Date(existingMarker.staleAt).getTime() > oneHourAgo
    ) {
      continue;
    }

    const nextContext: MaterialContextLike = {
      ...existing,
      _freshness: {
        staleAt: now.toISOString(),
        reason,
        ...(triggeredBy ? { triggeredBy } : {}),
      },
    };

    await db.studyPlan.update({
      where: { id: plan.id },
      data: {
        materialContext: JSON.parse(JSON.stringify(nextContext)),
      },
    });
    updatedCount++;
  }

  if (updatedCount > 0) {
    logger.info("Marked study plans stale", {
      studentId,
      courseId,
      reason,
      count: updatedCount,
    });
  }

  return { updated: updatedCount };
}

/**
 * Check whether a single plan's materialContext indicates it needs
 * regeneration. Used by the frontend to show a refresh banner.
 */
export function planFreshness(materialContext: unknown): {
  isStale: boolean;
  staleSince: Date | null;
  reason: StaleReason | null;
} {
  const ctx = materialContext as MaterialContextLike | null;
  const marker = ctx?._freshness;
  if (!marker) {
    return { isStale: false, staleSince: null, reason: null };
  }
  return {
    isStale: true,
    staleSince: new Date(marker.staleAt),
    reason: marker.reason,
  };
}

/**
 * Clear the stale marker for a plan. Called by the regeneration job once
 * a fresh plan has been written.
 */
export async function clearStaleMarker(planId: string): Promise<void> {
  const plan = await db.studyPlan.findUnique({
    where: { id: planId },
    select: { materialContext: true },
  });
  if (!plan) return;

  const ctx = (plan.materialContext as MaterialContextLike | null) ?? {};
  if (!ctx._freshness) return;

  const next: MaterialContextLike = { ...ctx };
  delete next._freshness;

  await db.studyPlan.update({
    where: { id: planId },
    data: {
      materialContext:
        Object.keys(next).length > 0
          ? JSON.parse(JSON.stringify(next))
          : null,
    },
  });
}
