/**
 * Phase 18 — `GET /api/ops/sandbox-runs`
 *
 * Admin-only listing of recent SandboxRun rows for the /ops dashboard.
 * Last 100 rows by default, filterable by `status` query param.
 */

import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";

export async function GET(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF", "UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;

  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const limit = Math.min(
    parseInt(url.searchParams.get("limit") ?? "100", 10) || 100,
    500,
  );

  const runs = await db.sandboxRun.findMany({
    where: status ? { status } : undefined,
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      userId: true,
      courseId: true,
      responseId: true,
      language: true,
      sourceHash: true,
      status: true,
      stdoutPreview: true,
      stderrPreview: true,
      testResults: true,
      runtimeMs: true,
      costUsd: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ runs });
}
