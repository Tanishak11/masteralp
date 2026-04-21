import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";

const patchSchema = z.object({
  status: z.enum(["OPEN", "TRIAGED", "IN_PROGRESS", "PR_DRAFTED", "RESOLVED", "WONTFIX", "DUPLICATE"]).optional(),
  priority: z.enum(["HIGH", "MEDIUM", "LOW"]).nullable().optional(),
  category: z.string().max(64).nullable().optional(),
});

/**
 * PATCH /api/admin/bugs/[id]
 *
 * Admin-only. Updates status/priority/category on a bug report.
 * Setting status to RESOLVED also stamps resolvedAt.
 */
export async function PATCH(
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

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      `Validation error: ${parsed.error.issues.map((i) => i.message).join(", ")}`,
      422,
    );
  }

  const data: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.status === "RESOLVED") {
    data.resolvedAt = new Date();
  }

  try {
    const bug = await db.bugReport.update({
      where: { id },
      data,
    });
    logger.info("Bug updated", { bugId: id, fields: Object.keys(parsed.data) });
    return NextResponse.json({ bug });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("Record to update not found")) return notFound("Bug not found");
    logger.error("Bug update failed", { bugId: id, error: msg });
    return apiError("Failed to update bug", 500);
  }
}
