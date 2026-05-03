import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getMemoryPreview } from "@/lib/services/learner-profile";

/**
 * GET /api/student/learner-profile/memory-preview — Phase 22 (Pillar 4) P22/3.
 *
 * Top-N most recent active AgentMemory rows. The full editable surface
 * is at /student/memory; this preview powers the third card on the
 * Learner Profile (/student/coach).
 */
export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const preview = await getMemoryPreview(userId);
  return NextResponse.json({ preview });
}
