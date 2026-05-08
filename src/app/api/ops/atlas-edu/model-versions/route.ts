import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { listVersions } from "@/lib/services/atlas-edu/version-registry";

/**
 * GET /api/ops/atlas-edu/model-versions
 *
 * Read-only list of `AtlasEduModelVersion` rows for the /ops surface.
 * Mutating routes live under /api/admin/atlas-edu/model-versions.
 */
export async function GET(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  const url = new URL(req.url);
  const limit = parseInt(url.searchParams.get("limit") ?? "50", 10) || 50;

  const versions = await listVersions(limit);
  return NextResponse.json({ versions });
}
