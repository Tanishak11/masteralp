import { logger } from "@/lib/logger";
import { resolveIntervention } from "@/lib/services/interventions";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function PATCH(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; interventionId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { interventionId } = await params;

  try {
    const updated = await resolveIntervention(interventionId, userId);
    return NextResponse.json(updated);
  } catch (err) {
    logger.error("Failed to resolve intervention", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to resolve intervention" },
      { status: 500 }
    );
  }
}
