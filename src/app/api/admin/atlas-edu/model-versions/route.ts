import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth, isErrorResponse, parseBody, apiError } from "@/lib/api-utils";
import { registerVersion } from "@/lib/services/atlas-edu/version-registry";

const bodySchema = z.object({
  name: z.string().min(1).max(120),
  baseModel: z.string().min(1),
  trainingDataset: z.unknown(),
  modalEndpoint: z.string().url().nullable().optional(),
  modelPath: z.string().nullable().optional(),
  costPer1kTokens: z.number().min(0).max(1).optional(),
});

/**
 * POST /api/admin/atlas-edu/model-versions
 *
 * Register a new `AtlasEduModelVersion` row in the TRAINING state. The
 * caller (typically a human running the GPU box workflow) supplies the
 * version name, base-model identifier, and a manifest describing the
 * training data it was built from. Eval lifecycle (markReady / promote)
 * lives at the [id] route.
 */
export async function POST(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const parsed = await parseBody(req, bodySchema);
  if (parsed instanceof NextResponse) return parsed;

  try {
    const version = await registerVersion({
      name: parsed.name,
      baseModel: parsed.baseModel,
      trainingDataset: parsed.trainingDataset as never,
      modalEndpoint: parsed.modalEndpoint ?? null,
      modelPath: parsed.modelPath ?? null,
      costPer1kTokens: parsed.costPer1kTokens,
    });
    return NextResponse.json({ version });
  } catch (err) {
    return apiError(
      `Register failed: ${err instanceof Error ? err.message : String(err)}`,
      400,
    );
  }
}
