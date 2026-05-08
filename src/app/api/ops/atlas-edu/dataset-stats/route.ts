import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

/**
 * GET /api/ops/atlas-edu/dataset-stats
 *
 * Roll-up of trace volume by agent + modelUsed across the last 7 / 30 days
 * and total. Surfaces the "are we ready to train?" gate — Phase 20 brief
 * sets a soft threshold of ≥200 captured traces per agent before kicking
 * the SFT pipeline.
 */
export async function GET() {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const now = Date.now();
  const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const since30d = new Date(now - 30 * 24 * 60 * 60 * 1000);

  const [byAgent7d, byAgent30d, byAgentTotal, byModel, total, captureEnabled] = await Promise.all([
    db.agentTrainingTrace.groupBy({
      by: ["agentId"],
      where: { capturedAt: { gte: since7d } },
      _count: { _all: true },
    }),
    db.agentTrainingTrace.groupBy({
      by: ["agentId"],
      where: { capturedAt: { gte: since30d } },
      _count: { _all: true },
    }),
    db.agentTrainingTrace.groupBy({
      by: ["agentId"],
      _count: { _all: true },
    }),
    db.agentTrainingTrace.groupBy({
      by: ["modelUsed"],
      _count: { _all: true },
    }),
    db.agentTrainingTrace.count(),
    Promise.resolve(process.env.ATLAS_EDU_TRACE_CAPTURE === "1"),
  ]);

  const byAgent: Record<string, { d7: number; d30: number; total: number }> = {};
  for (const r of byAgentTotal) {
    byAgent[r.agentId] = { d7: 0, d30: 0, total: r._count._all };
  }
  for (const r of byAgent30d) {
    if (!byAgent[r.agentId]) byAgent[r.agentId] = { d7: 0, d30: 0, total: 0 };
    byAgent[r.agentId]!.d30 = r._count._all;
  }
  for (const r of byAgent7d) {
    if (!byAgent[r.agentId]) byAgent[r.agentId] = { d7: 0, d30: 0, total: 0 };
    byAgent[r.agentId]!.d7 = r._count._all;
  }

  return NextResponse.json({
    total,
    captureEnabled,
    byAgent,
    byModel: byModel.map((r) => ({ model: r.modelUsed, count: r._count._all })),
    trainGate: { perAgentTotal: 200 },
  });
}
