import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";
import {
  openPrFromProposal,
  BugFixValidationError,
  type BugFixProposal,
} from "@/lib/services/bug-fix-drafter";

const bodySchema = z.object({
  confirm: z.literal(true),
});

/**
 * POST /api/admin/bugs/[id]/open-pr
 *
 * Admin-only. Takes the stored aiProposal and opens a PR via the GitHub API.
 * Requires an explicit `{ confirm: true }` body so a misclick can't ship.
 * Requires GITHUB_APP_TOKEN + GITHUB_REPO env vars — returns 503 if absent.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await requireAuth("UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;

  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON body", 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Must POST {\"confirm\": true} to open a PR.", 422);
  }

  const bug = await db.bugReport.findUnique({ where: { id } });
  if (!bug) return notFound("Bug not found");
  if (!bug.aiProposal) return apiError("No proposal on this bug — run Draft fix first.", 409);

  try {
    const proposal = bug.aiProposal as unknown as BugFixProposal;
    const result = await openPrFromProposal(
      { id: bug.id, title: bug.title, priority: bug.priority },
      proposal,
    );

    const updated = await db.bugReport.update({
      where: { id },
      data: {
        prUrl: result.prUrl,
        status: "PR_DRAFTED",
      },
    });

    logger.info("Bug PR opened", { bugId: id, prUrl: result.prUrl });
    return NextResponse.json({ bug: updated, prUrl: result.prUrl });
  } catch (err) {
    if (err instanceof BugFixValidationError) {
      logger.warn("Bug-fix PR rejected", { bugId: id, code: err.code, reason: err.message });
      return apiError(err.message, err.code === "PROVIDER_FAILED" ? 503 : 422);
    }
    logger.error("Bug-fix PR route failed", {
      bugId: id,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Failed to open PR", 500);
  }
}
