import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

/**
 * GET /api/ops/atlas-edu/traces
 *
 * Paginated browser of `agent_training_traces` for /ops. Returns trace
 * summaries (no `messages` body — see `/api/ops/atlas-edu/traces/[id]`
 * for the full payload). Cursor-based to keep the index hot.
 *
 * Query params:
 *   - agentId (optional)        e.g. "verifier"
 *   - cursor (optional)         last trace id from prior page
 *   - limit (optional, ≤100)    default 50
 */
export async function GET(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const url = new URL(req.url);
  const agentId = url.searchParams.get("agentId") ?? undefined;
  const cursor = url.searchParams.get("cursor") ?? undefined;
  const limit = Math.min(
    Math.max(parseInt(url.searchParams.get("limit") ?? "50", 10) || 50, 1),
    100,
  );

  const traces = await db.agentTrainingTrace.findMany({
    where: agentId ? { agentId } : undefined,
    orderBy: [{ capturedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      agentId: true,
      promptVersion: true,
      sessionId: true,
      modelUsed: true,
      inputTokens: true,
      outputTokens: true,
      stopReason: true,
      verifierScore: true,
      tags: true,
      capturedAt: true,
      userId: true,
      courseId: true,
    },
  });

  const hasMore = traces.length > limit;
  const page = hasMore ? traces.slice(0, limit) : traces;
  const nextCursor = hasMore ? page[page.length - 1]!.id : null;

  return NextResponse.json({ traces: page, nextCursor });
}
