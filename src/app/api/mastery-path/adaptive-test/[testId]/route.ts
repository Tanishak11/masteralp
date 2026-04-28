import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { readSnapshot } from "@/lib/services/adaptive-test";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ testId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { testId } = await params;
  const snapshot = await readSnapshot(testId, userId);
  if (!snapshot) {
    return NextResponse.json(
      { error: "Adaptive test not found" },
      { status: 404 },
    );
  }
  return NextResponse.json(snapshot);
}
