import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { buildConceptGraph } from "@/lib/services/concept-graph";

export async function GET(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  if (!courseId) {
    return apiError("courseId is required");
  }

  try {
    const graph = await buildConceptGraph(userId, courseId);
    return NextResponse.json(graph);
  } catch (err) {
    console.error("[concept-graph]", err);
    return apiError("Failed to build concept graph", 500);
  }
}
