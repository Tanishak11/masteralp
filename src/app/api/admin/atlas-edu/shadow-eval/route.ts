import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth, isErrorResponse, parseBody, apiError } from "@/lib/api-utils";
import { runShadowEval } from "@/lib/services/atlas-edu/shadow-eval";

const bodySchema = z.object({
  modelVersionId: z.string().min(1),
  agentIds: z.array(z.string().min(1)).optional(),
  limit: z.number().int().positive().max(200).optional(),
});

/**
 * POST /api/admin/atlas-edu/shadow-eval
 *
 * Synchronously runs the side-by-side shadow eval against the given model
 * version. Persists `AtlasEduShadowEvalRun` rows for every fixture and
 * returns the aggregate summary (pass-rate parity, mean agreement, cost
 * + latency deltas).
 *
 * Distilled-side errors are caught and persisted as rows with
 * `errorMessage` set; the API never 500s for a Modal outage. It will 500
 * if the caller's `modelVersionId` is missing or the eval harness itself
 * crashes.
 */
export async function POST(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const parsed = await parseBody(req, bodySchema);
  if (parsed instanceof NextResponse) return parsed;

  try {
    const summary = await runShadowEval({
      modelVersionId: parsed.modelVersionId,
      agentIds: parsed.agentIds,
      limit: parsed.limit,
    });
    return NextResponse.json({ summary });
  } catch (err) {
    return apiError(
      `Shadow eval failed: ${err instanceof Error ? err.message : String(err)}`,
      500,
    );
  }
}
