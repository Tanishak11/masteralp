import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";
import { getMemoryProvenance } from "@/lib/services/agent-memory/provenance";

/**
 * GET /api/student/memory/[id]/provenance — payload for the "Why is this
 * here?" affordance on a single AgentMemory row. Validates ownership
 * before returning.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { id } = await params;

  const memory = await db.agentMemory.findUnique({
    where: { id },
    select: { studentId: true },
  });
  if (!memory) return notFound("Memory not found");
  if (memory.studentId !== auth.userId) return notFound("Memory not found");

  const provenance = await getMemoryProvenance(id);
  return NextResponse.json({ provenance });
}
