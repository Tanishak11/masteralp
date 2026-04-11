import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { completeSession } from "@/lib/services/session-engine";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const { sessionId } = await params;
    const result = await completeSession(sessionId, userId);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[sessions/complete]", err);
    return apiError("Failed to complete session", 500);
  }
}
