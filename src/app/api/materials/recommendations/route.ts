import { NextResponse } from "next/server";
import { getStudentRecommendations } from "@/lib/services/content-intelligence";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId") ?? undefined;

  const recommendations = await getStudentRecommendations(userId, courseId);
  return NextResponse.json(recommendations);
}
