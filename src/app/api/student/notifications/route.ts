import { db } from "@/lib/db";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const interventions = await db.intervention.findMany({
    where: {
      studentId: userId,
      status: { in: ["ACTIVE", "ACKNOWLEDGED"] },
    },
    select: {
      id: true,
      type: true,
      title: true,
      message: true,
      status: true,
      createdAt: true,
      course: { select: { id: true, code: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const notifications = interventions.map((i) => ({
    id: i.id,
    type: "intervention",
    title: i.title,
    body: i.message ?? `New message from ${i.course.code}`,
    href: "/student/messages",
    createdAt: i.createdAt.toISOString(),
    read: i.status !== "ACTIVE",
  }));

  return NextResponse.json({ notifications });
}

export async function PATCH(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const ids: string[] = body.ids;
  if (!Array.isArray(ids)) {
    return NextResponse.json({ error: "ids required" }, { status: 400 });
  }

  await db.intervention.updateMany({
    where: {
      id: { in: ids },
      studentId: userId,
      status: "ACTIVE",
    },
    data: { status: "ACKNOWLEDGED" },
  });

  return NextResponse.json({ acknowledged: true });
}
