import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

/**
 * GET /api/ops/atlas-edu/shadow-eval-runs
 *
 * Paginated browser of `AtlasEduShadowEvalRun` rows. Used by the shadow-
 * evals ops page; defaults to the most recent 100. Filter on
 * `modelVersionId` and/or `agentId`.
 */
export async function GET(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const url = new URL(req.url);
  const modelVersionId = url.searchParams.get("modelVersionId") ?? undefined;
  const agentId = url.searchParams.get("agentId") ?? undefined;
  const limit = Math.min(
    Math.max(parseInt(url.searchParams.get("limit") ?? "100", 10) || 100, 1),
    500,
  );

  const where = {
    ...(modelVersionId ? { modelVersionId } : {}),
    ...(agentId ? { agentId } : {}),
  };

  const [runs, total] = await Promise.all([
    db.atlasEduShadowEvalRun.findMany({
      where,
      orderBy: { ranAt: "desc" },
      take: limit,
      include: {
        modelVersion: { select: { name: true, status: true } },
      },
    }),
    db.atlasEduShadowEvalRun.count({ where }),
  ]);

  return NextResponse.json({ runs, total });
}
