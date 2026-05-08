import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isErrorResponse, requireAuth } from "@/lib/api-utils";
import { invalidateRetrievalWeights } from "@/lib/services/retrieval-weights";

export const dynamic = "force-dynamic";

/**
 * POST /api/ops/learning-loop/retrieval-weights/[id]/promote
 *
 * Promotes a RetrievalWeights row. In one transaction:
 *   • retire the prior active row (set retiredAt)
 *   • promote the target (set promotedAt + promotedBy)
 *   • write a RETRIEVAL_WEIGHTS_PROMOTED LearningEvent
 *
 * Then invalidate the retrieval-weights cache so retrieveChunks() picks up
 * the new bag on the next call.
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
  const candidate = await db.retrievalWeights.findUnique({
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
    return NextResponse.json({ error: "Weights row not found" }, { status: 404 });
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

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.retrievalWeights.updateMany({
      where: { promotedAt: { not: null }, retiredAt: null },
      data: { retiredAt: now },
    });
    await tx.retrievalWeights.update({
      where: { id: candidate.id },
      data: { promotedAt: now, promotedBy: userId },
    });
    await tx.learningEvent.create({
      data: {
        type: "RETRIEVAL_WEIGHTS_PROMOTED",
        userId,
        payload: {
          version: candidate.version,
          evalScore: candidate.evalScore,
        },
      },
    });
  });

  invalidateRetrievalWeights();

  return NextResponse.json({
    ok: true,
    version: candidate.version,
  });
}
