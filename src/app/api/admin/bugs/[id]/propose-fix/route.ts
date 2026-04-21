import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";
import { proposeFix, BugFixValidationError } from "@/lib/services/bug-fix-drafter";

/**
 * POST /api/admin/bugs/[id]/propose-fix
 *
 * Admin-only. Generates an AI fix proposal for a bug, validates against
 * guardrails (priority, file count, diff size, denylist), and stores it on
 * the bug row's aiProposal field. Does NOT touch the repo.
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
    const proposal = await proposeFix({
      id: bug.id,
      title: bug.title,
      description: bug.description,
      priority: bug.priority,
      aiSummary: bug.aiSummary,
      pageUrl: bug.pageUrl,
      route: bug.route,
      category: bug.category,
    });

    const updated = await db.bugReport.update({
      where: { id },
      data: { aiProposal: proposal as unknown as object },
    });

    logger.info("Bug-fix proposal generated", {
      bugId: id,
      files: proposal.changes.length,
    });
    return NextResponse.json({ bug: updated });
  } catch (err) {
    if (err instanceof BugFixValidationError) {
      logger.info("Bug-fix proposal rejected", { bugId: id, code: err.code, reason: err.message });
      return apiError(err.message, err.code === "PROVIDER_FAILED" ? 503 : 422);
    }
    logger.error("Bug-fix propose route failed", {
      bugId: id,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Fix proposal failed", 500);
  }
}
