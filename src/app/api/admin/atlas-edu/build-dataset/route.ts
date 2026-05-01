import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth, isErrorResponse, parseBody, apiError } from "@/lib/api-utils";
import { buildTrainingDataset } from "@/lib/services/atlas-edu/dataset-builder";

const bodySchema = z.object({
  agentIds: z.array(z.string().min(1)).min(1),
  from: z.string().datetime().nullable().optional(),
  to: z.string().datetime().nullable().optional(),
  minVerifierScore: z.number().min(0).max(1).nullable().optional(),
  splits: z
    .object({ train: z.number().min(0).max(1), val: z.number().min(0).max(1) })
    .optional(),
  limit: z.number().int().positive().max(200_000).optional(),
});

/**
 * POST /api/admin/atlas-edu/build-dataset
 *
 * Synchronously runs the dataset-builder over `agent_training_traces` and
 * returns the manifest (path on disk + counts). For V1 the JSONL is
 * written to `tmp/atlas-edu-datasets/<ts>.jsonl` on the box that handles
 * the request — fine for development. Production blob-storage upload is
 * deferred to 20b once a real training cycle is greenlit.
 */
export async function POST(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const parsed = await parseBody(req, bodySchema);
  if (parsed instanceof NextResponse) return parsed;

  try {
    const manifest = await buildTrainingDataset({
      agentIds: parsed.agentIds,
      from: parsed.from ? new Date(parsed.from) : null,
      to: parsed.to ? new Date(parsed.to) : null,
      minVerifierScore: parsed.minVerifierScore ?? null,
      splits: parsed.splits,
      limit: parsed.limit,
    });
    return NextResponse.json({ manifest });
  } catch (err) {
    return apiError(
      `Dataset build failed: ${err instanceof Error ? err.message : String(err)}`,
      500,
    );
  }
}
