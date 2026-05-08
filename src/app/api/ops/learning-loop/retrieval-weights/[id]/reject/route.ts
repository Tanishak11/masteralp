import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isErrorResponse, requireAuth } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

/**
 * POST /api/ops/learning-loop/retrieval-weights/[id]/reject
 *
 * Soft-retires a non-promoted RetrievalWeights row so it stops appearing in
 * the pending-review queue. Promoted rows can't be rejected — promote a
 * replacement instead.
 *
 * Gated to MASTERALP_STAFF.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(auth)) return auth;

  const { id } = await params;
  const row = await db.retrievalWeights.findUnique({
    where: { id },
    select: { id: true, retiredAt: true, promotedAt: true, version: true },
  });
  if (!row) {
    return NextResponse.json({ error: "Weights row not found" }, { status: 404 });
  }
  if (row.retiredAt) {
    return NextResponse.json({ error: "Already retired" }, { status: 409 });
  }
  if (row.promotedAt) {
    return NextResponse.json(
      {
        error:
          "Promoted rows cannot be rejected — promote a replacement instead",
      },
      { status: 409 },
    );
  }

  await db.retrievalWeights.update({
    where: { id: row.id },
    data: { retiredAt: new Date() },
  });

  return NextResponse.json({ ok: true, version: row.version });
}
