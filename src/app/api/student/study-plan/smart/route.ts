import { logger } from "@/lib/logger";
import { computeSmartStudyView } from "@/lib/services/study-plan-intelligence";
import { ensureColdStartPlansForStudent } from "@/lib/services/cold-start-plan";
import { db } from "@/lib/db";
import { NextResponse, after } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";

export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const view = await computeSmartStudyView(userId);

    // ── Cold-start kickoff ──
    //
    // If the student has no active study plans yet but they ARE enrolled
    // in a course that has READY materials, we kick off a cold-start
    // generation in the background via Next.js `after()`. This stays
    // alive past the response flush on Vercel via waitUntil().
    //
    // We return `isBuildingPlan: true` so the UI can render a friendly
    // "we're building your starter plan" state instead of the old
    // "take an assessment" empty state. The client refetches every few
    // seconds while this flag is set, and the next response will include
    // the freshly-created plan.
    //
    // We compute the eligibility check INLINE (one fast count query) so
    // we can decide whether to kick off the background work AND whether
    // to set the building flag in the same request.
    let isBuildingPlan = false;
    if (view.plans.length === 0) {
      // Material has no `course` relation defined, so we do this in two
      // hops: first find the courseIds the student is enrolled in, then
      // check whether any of those courses have at least one READY
      // material we could ground a plan in.
      const enrollments = await db.enrollment.findMany({
        where: { studentId: userId },
        select: { courseId: true },
      });
      const courseIds = enrollments.map((e) => e.courseId);
      const eligibleMaterial =
        courseIds.length > 0
          ? await db.material.findFirst({
              where: {
                courseId: { in: courseIds },
                processingStatus: "READY",
              },
              select: { courseId: true },
            })
          : null;

      if (eligibleMaterial) {
        isBuildingPlan = true;
        after(async () => {
          try {
            const result = await ensureColdStartPlansForStudent(userId);
            logger.info("Cold-start kickoff completed", {
              userId,
              created: result.created.length,
              skipped: result.skipped.length,
            });
          } catch (err) {
            logger.error("Cold-start kickoff failed", {
              userId,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        });
      }
    }

    return NextResponse.json({ ...view, isBuildingPlan });
  } catch (err) {
    logger.error("Failed to compute smart study view", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Failed to load study plan" },
      { status: 500 }
    );
  }
}
