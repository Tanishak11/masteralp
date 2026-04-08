import { getConfidenceAnalytics } from "@/lib/services/analytics";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;

  const { courseId } = await params;
  const data = await getConfidenceAnalytics(courseId);
  return NextResponse.json(data);
}
