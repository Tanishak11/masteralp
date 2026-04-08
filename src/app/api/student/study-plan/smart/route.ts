import { logger } from "@/lib/logger";
import { computeSmartStudyView } from "@/lib/services/study-plan-intelligence";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const view = await computeSmartStudyView(userId);
    return NextResponse.json(view);
  } catch (err) {
    logger.error("Failed to compute smart study view", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to load study plan" },
      { status: 500 }
    );
  }
}
