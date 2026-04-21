import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";
import { triageBugReport } from "@/lib/services/bug-triage";

/**
 * POST /api/admin/bugs/[id]/triage
 *
 * Admin-only. Runs AI triage on a bug report — assigns priority/category/summary
 * via the configured cheap AI provider, falling back to MEDIUM on any failure.
 * Bumps status from OPEN to TRIAGED.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await requireAuth("UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;

  const { id } = await params;

  const bug = await db.bugReport.findUnique({ where: { id } });
  if (!bug) return notFound("Bug not found");

  try {
    const result = await triageBugReport({
      title: bug.title,
      description: bug.description,
      pageUrl: bug.pageUrl,
      route: bug.route,
      reporterRole: bug.reporterRole,
    });

    const updated = await db.bugReport.update({
      where: { id },
      data: {
        priority: result.priority,
        category: result.category,
        aiSummary: result.summary,
        aiRationale: result.rationale,
        aiTriagedAt: new Date(),
        status: bug.status === "OPEN" ? "TRIAGED" : bug.status,
      },
    });

    logger.info("Bug triaged", { bugId: id, priority: result.priority, category: result.category });
    return NextResponse.json({ bug: updated });
  } catch (err) {
    logger.error("Bug triage route failed", {
      bugId: id,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Triage failed", 500);
  }
}
