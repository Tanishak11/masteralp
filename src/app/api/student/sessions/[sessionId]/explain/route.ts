import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { getExplanation } from "@/lib/services/session-engine";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const { sessionId } = await params;
    const body = await req.json();
    const { type } = body as { type: "simpler" | "from_notes" };

    if (!type || !["simpler", "from_notes"].includes(type)) {
      return apiError("type must be 'simpler' or 'from_notes'");
    }

    const result = await getExplanation(sessionId, userId, type);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[sessions/explain]", err);
    return apiError("Failed to generate explanation", 500);
  }
}
