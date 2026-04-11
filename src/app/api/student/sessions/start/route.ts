import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { startSession } from "@/lib/services/session-engine";

export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const body = await req.json();
    const { topicName, courseId, missionId } = body as {
      topicName: string;
      courseId: string;
      missionId?: string;
    };

    if (!topicName || !courseId) {
      return apiError("topicName and courseId are required");
    }

    const state = await startSession(userId, courseId, topicName, missionId);
    return NextResponse.json(state);
  } catch (err) {
    console.error("[sessions/start]", err);
    return apiError("Failed to start session", 500);
  }
}
