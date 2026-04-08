import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
const bodySchema = z.object({
  action: z.enum(["APPROVED", "REJECTED"]),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ retakeId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { retakeId } = await ctx.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const retake = await db.retakeVersion.findUnique({
    where: { id: retakeId },
    include: {
      assessment: { include: { course: true } },
    },
  });

  if (!retake) {
    return NextResponse.json({ error: "Retake not found" }, { status: 404 });
  }

  if (retake.assessment.course.professorId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (retake.approvalStatus !== "PENDING_REVIEW") {
    return NextResponse.json(
      { error: "This retake is not awaiting review" },
      { status: 400 }
    );
  }

  const { action } = parsed.data;
  const now = new Date();

  const updated = await db.retakeVersion.update({
    where: { id: retakeId },
    data:
      action === "APPROVED"
        ? {
            approvalStatus: "APPROVED",
            approvedById: userId,
            approvedAt: now,
            releasedAt: now,
          }
        : {
            approvalStatus: "REJECTED",
            approvedById: userId,
            approvedAt: now,
            releasedAt: null,
          },
  });

  return NextResponse.json({ retake: updated });
}
