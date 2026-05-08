import { NextResponse } from "next/server";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import { dismissNudge } from "@/lib/services/nudges";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  const { id } = await params;
  const ok = await dismissNudge({ studentId: auth.userId, id });
  if (!ok) return apiError("Nudge not found or already dismissed", 404);
  return NextResponse.json({ ok: true });
}
