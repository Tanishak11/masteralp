import { NextResponse } from "next/server";
import { db } from "@/lib/db";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const folders = await db.materialFolder.findMany({
    where: { userId: userId },
    include: {
      _count: { select: { materials: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return NextResponse.json(folders);
}

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  const color = typeof body.color === "string" ? body.color : undefined;
  const parentId = typeof body.parentId === "string" ? body.parentId : undefined;

  if (!name) {
    return NextResponse.json({ error: "Folder name is required" }, { status: 400 });
  }

  const existing = await db.materialFolder.findFirst({
    where: { userId: userId, name, parentId: parentId ?? null },
  });
  if (existing) {
    return NextResponse.json({ error: "A folder with this name already exists" }, { status: 409 });
  }

  const folder = await db.materialFolder.create({
    data: {
      userId: userId,
      name,
      color,
      parentId,
    },
  });

  return NextResponse.json(folder, { status: 201 });
}
