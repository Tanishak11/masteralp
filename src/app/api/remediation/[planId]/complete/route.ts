import { NextResponse } from "next/server";
import { db } from "@/lib/db";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(_req: Request, { params }: { params: Promise<{ planId: string }> }) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { planId } = await params;

  const updated = await db.remediationPlan.updateMany({
    where: { id: planId, studentId: userId },
    data: { status: "COMPLETED", completedAt: new Date() },
  });

  if (updated.count === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const plan = await db.remediationPlan.findUnique({ where: { id: planId } });
  return NextResponse.json({ plan });
}
