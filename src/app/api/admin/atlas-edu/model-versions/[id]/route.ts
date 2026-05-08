import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth, isErrorResponse, parseBody, apiError, notFound } from "@/lib/api-utils";
import {
  getById,
  markReady,
  promote,
  retire,
} from "@/lib/services/atlas-edu/version-registry";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("markReady"),
    evalSummary: z.unknown(),
  }),
  z.object({ action: z.literal("promote") }),
  z.object({ action: z.literal("retire") }),
]);

/**
 * PATCH /api/admin/atlas-edu/model-versions/[id]
 *
 * Lifecycle transitions for a registered version:
 *   - markReady  (TRAINING → READY)   — supply evalSummary JSON.
 *   - promote    (READY    → ACTIVE)  — auto-retires the prior ACTIVE.
 *   - retire     (any      → RETIRED).
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const { id } = await params;
  const existing = await getById(id);
  if (!existing) return notFound("Version not found");

  const parsed = await parseBody(req, bodySchema);
  if (parsed instanceof NextResponse) return parsed;

  try {
    if (parsed.action === "markReady") {
      const updated = await markReady(id, parsed.evalSummary as never);
      return NextResponse.json({ version: updated });
    }
    if (parsed.action === "promote") {
      if (existing.status !== "READY" && existing.status !== "ACTIVE") {
        return apiError(
          `Cannot promote from status=${existing.status}; mark ready first.`,
          409,
        );
      }
      const updated = await promote(id);
      return NextResponse.json({ version: updated });
    }
    const updated = await retire(id);
    return NextResponse.json({ version: updated });
  } catch (err) {
    return apiError(
      `Lifecycle action failed: ${err instanceof Error ? err.message : String(err)}`,
      500,
    );
  }
}
