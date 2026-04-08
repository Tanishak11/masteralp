import { logger } from "@/lib/logger";
import { completeMissionItem } from "@/lib/services/study-plan";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function PATCH(
  _req: Request,
  { params }: { params: Promise<{ missionId: string; itemId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { itemId } = await params;

  try {
    await completeMissionItem(itemId, userId);
    return NextResponse.json({ success: true });
  } catch (err) {
    logger.error("Failed to complete mission item", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to complete item" },
      { status: 500 }
    );
  }
}
