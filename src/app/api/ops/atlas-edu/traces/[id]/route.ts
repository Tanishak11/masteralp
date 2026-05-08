import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";

/**
 * GET /api/ops/atlas-edu/traces/[id]
 *
 * Full trace payload for the trace-detail drawer. Includes `messages`,
 * `toolDefinitions`, `toolCalls`, `finalOutput`, `rawCompletion`. Used by
 * /ops/atlas-edu/traces (not by callers outside ops) — pagination uses
 * the slim list endpoint.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const { id } = await params;
  const trace = await db.agentTrainingTrace.findUnique({ where: { id } });
  if (!trace) return notFound("Trace not found");

  return NextResponse.json({ trace });
}
