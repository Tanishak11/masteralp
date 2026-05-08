import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isErrorResponse, requireAuth } from "@/lib/api-utils";
import { invalidateActivePrompt } from "@/lib/agents/council/active-prompt";

export const dynamic = "force-dynamic";

/**
 * POST /api/ops/learning-loop/[id]/promote
 *
 * Promotes a PromptCandidate. In one transaction:
 *   • retire any prior active candidate for the same agentId (set retiredAt)
 *   • promote the target (set promotedAt + promotedBy)
 *   • write a PROMPT_CANDIDATE_PROMOTED LearningEvent for audit
 *
 * Then invalidate the active-prompt cache so the new prompt takes effect on
 * the next councilCall (within the LRU TTL even without invalidation, but
 * this makes promotion feel immediate to the operator).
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
  const candidate = await db.promptCandidate.findUnique({
    where: { id },
    select: {
      id: true,
      agentId: true,
      promotedAt: true,
      retiredAt: true,
      evalScore: true,
    },
  });
  if (!candidate) {
    return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
  }
  if (candidate.retiredAt) {
    return NextResponse.json(
      { error: "Candidate is retired" },
      { status: 409 },
    );
  }
  if (candidate.promotedAt) {
    return NextResponse.json(
      { error: "Candidate is already promoted" },
      { status: 409 },
    );
  }
  if (candidate.evalScore === null || candidate.evalScore === undefined) {
    return NextResponse.json(
      { error: "Candidate has no evalScore — cannot promote" },
      { status: 422 },
    );
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.promptCandidate.updateMany({
      where: {
        agentId: candidate.agentId,
        promotedAt: { not: null },
        retiredAt: null,
      },
      data: { retiredAt: now },
    });
    await tx.promptCandidate.update({
      where: { id: candidate.id },
      data: { promotedAt: now, promotedBy: userId },
    });
    await tx.learningEvent.create({
      data: {
        type: "PROMPT_CANDIDATE_PROMOTED",
        userId,
        payload: {
          agentId: candidate.agentId,
          candidateId: candidate.id,
          evalScore: candidate.evalScore,
        },
      },
    });
  });

  invalidateActivePrompt(candidate.agentId);

  return NextResponse.json({ ok: true, candidateId: candidate.id });
}
