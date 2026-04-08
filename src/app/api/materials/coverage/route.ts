import { NextResponse } from "next/server";
import { getCourseCoverageAnalysis } from "@/lib/services/content-intelligence";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth("PROFESSOR", "TEACHING_ASSISTANT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId");
  if (!courseId) {
    return NextResponse.json({ error: "courseId is required" }, { status: 400 });
  }

  const coverage = await getCourseCoverageAnalysis(courseId, userId);
  return NextResponse.json(coverage);
}
