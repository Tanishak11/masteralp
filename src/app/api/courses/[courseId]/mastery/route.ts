import { logger } from "@/lib/logger";
import { getClassMasteryHeatmap } from "@/lib/services/mastery";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;

  const { courseId } = await params;

  try {
    const data = await getClassMasteryHeatmap(courseId);
    return NextResponse.json(data);
  } catch (err) {
    logger.error("Failed to get class mastery", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to load mastery data" },
      { status: 500 }
    );
  }
}
