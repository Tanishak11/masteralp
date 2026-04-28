import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isErrorResponse, requireAuth } from "@/lib/api-utils";
import { invalidateActivePolicy } from "@/lib/agents/director/phase-policy-inference";

export const dynamic = "force-dynamic";

/**
 * POST /api/ops/learning-loop/phase-policy/[id]/promote
 *
 * Promotes a PhasePolicyVersion. In one transaction:
 *   • retire the prior active row (set retiredAt)
 *   • promote the target (set promotedAt + promotedBy)
 *   • write a PHASE_POLICY_PROMOTED LearningEvent
 *
 * Then invalidate the active-policy cache so the inference engine picks
 * up the new weights on the next getDirectorPlan call.
 *
 * Gated to MASTERALP_STAFF.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { id } = await params;
  const candidate = await db.phasePolicyVersion.findUnique({
    where: { id },
    select: {
      id: true,
      version: true,
      promotedAt: true,
      retiredAt: true,
      evalScore: true,
    },
  });
  if (!candidate) {
    return NextResponse.json({ error: "Policy not found" }, { status: 404 });
  }
  if (candidate.retiredAt) {
    return NextResponse.json({ error: "Row is retired" }, { status: 409 });
  }
  if (candidate.promotedAt) {
    return NextResponse.json(
      { error: "Row is already promoted" },
      { status: 409 },
    );
  }
  if (candidate.evalScore === null || candidate.evalScore === undefined) {
    return NextResponse.json(
      { error: "Policy has no evalScore — refusing to promote untested artifact" },
      { status: 422 },
    );
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.phasePolicyVersion.updateMany({
      where: { promotedAt: { not: null }, retiredAt: null },
      data: { retiredAt: now },
    });
    await tx.phasePolicyVersion.update({
      where: { id: candidate.id },
      data: { promotedAt: now, promotedBy: userId },
    });
    await tx.learningEvent.create({
      data: {
        type: "PHASE_POLICY_PROMOTED",
        userId,
        payload: {
          version: candidate.version,
          evalScore: candidate.evalScore,
        },
      },
    });
  });

  invalidateActivePolicy();

  return NextResponse.json({ ok: true, version: candidate.version });
}
