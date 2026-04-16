import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { submitReflection } from "@/lib/services/session-engine";
import type { ReflectionData } from "@/lib/types/session";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const { sessionId } = await params;
    const body = (await req.json()) as ReflectionData;

    if (!body.hardest || !body.nextAction || !body.teachBack) {
      return apiError("Missing required reflection fields", 400);
    }

    const result = await submitReflection(sessionId, userId, body);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[sessions/reflect]", err);
    return apiError("Failed to submit reflection", 500);
  }
}
