import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isErrorResponse, requireAuth } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

/**
 * POST /api/ops/learning-loop/[id]/reject
 *
 * Soft-retires a PromptCandidate without promoting it. Sets retiredAt only;
 * promotedAt stays null (so it never appears in the active-prompt query).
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
  const candidate = await db.promptCandidate.findUnique({
    where: { id },
    select: { id: true, retiredAt: true, promotedAt: true },
  });
  if (!candidate) {
    return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
  }
  if (candidate.retiredAt) {
    return NextResponse.json({ error: "Already retired" }, { status: 409 });
  }
  if (candidate.promotedAt) {
    return NextResponse.json(
      { error: "Promoted candidates cannot be rejected — promote a replacement instead" },
      { status: 409 },
    );
  }

  await db.promptCandidate.update({
    where: { id: candidate.id },
    data: { retiredAt: new Date() },
  });

  return NextResponse.json({ ok: true, candidateId: candidate.id });
}
