import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(_req: Request, { params }: { params: Promise<{ planId: string }> }) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { planId } = await params;

  const updated = await db.remediationPlan.updateMany({
    where: { id: planId, studentId: session.user.id },
    data: { status: "COMPLETED", completedAt: new Date() },
  });

  if (updated.count === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const plan = await db.remediationPlan.findUnique({ where: { id: planId } });
  return NextResponse.json({ plan });
}
