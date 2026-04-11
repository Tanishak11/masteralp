import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { buildSessionState } from "@/lib/services/session-engine";
import { db } from "@/lib/db";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const { sessionId } = await params;

    // Verify ownership
    const session = await db.studySession.findUnique({ where: { id: sessionId } });
    if (!session || session.studentId !== userId) {
      return apiError("Session not found", 404);
    }

    const state = await buildSessionState(sessionId);
    return NextResponse.json(state);
  } catch (err) {
    console.error("[sessions/get]", err);
    return apiError("Failed to load session", 500);
  }
}
