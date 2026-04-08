import { NextResponse } from "next/server";
import { db } from "@/lib/db";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? undefined;

  const where: Record<string, unknown> = { userId: userId };
  if (type) where.type = type;

  const generated = await db.generatedContent.findMany({
    where,
    include: {
      sources: {
        include: {
          material: { select: { id: true, title: true, processingStatus: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json(generated);
}
