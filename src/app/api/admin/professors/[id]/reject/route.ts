import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse, apiError, notFound } from "@/lib/api-utils";
import { getEmailProvider } from "@/lib/email/provider";
import { professorRejectedEmail } from "@/lib/email/templates";
import { logEvent } from "@/lib/services/events";
import { recordAuditEvent, auditCtxFromRequest } from "@/lib/audit-log";

const bodySchema = z
  .object({
    reason: z.string().trim().max(1000).optional(),
  })
  .optional();

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await requireAuth("UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;

  const { id } = await params;
  if (!id) return apiError("Missing professor id", 400);

  // Reason is optional — admin may reject without an explanation.
  let reason: string | undefined;
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = bodySchema.parse(raw);
    reason = parsed?.reason?.trim() || undefined;
  } catch {
    return apiError("Invalid request body", 400);
  }

  const target = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      approvalStatus: true,
    },
  });

  if (!target) return notFound("Professor not found");
  if (target.role !== "PROFESSOR") {
    return apiError("Target user is not a professor", 400);
  }
  if (target.approvalStatus === "REJECTED") {
    return apiError("Professor is already rejected", 409);
  }

  const updated = await db.user.update({
    where: { id },
    data: {
      approvalStatus: "REJECTED",
      approvalActedAt: new Date(),
      approvalActedBy: authResult.userId,
      approvalReason: reason ?? null,
    },
    select: { id: true, approvalStatus: true, approvalReason: true },
  });

  await logEvent({
    type: "PROFESSOR_REJECTED",
    userId: authResult.userId,
    payload: {
      professorId: target.id,
      professorEmail: target.email,
      previousStatus: target.approvalStatus,
      reason: reason ?? null,
    },
  });
  // 2026-05 audit P1-2: structured AuditLog row alongside legacy logEvent.
  const auditCtx = auditCtxFromRequest(req);
  await recordAuditEvent({
    actorId: authResult.userId,
    actorRole: "UNIVERSITY_ADMIN",
    entity: "USER",
    entityId: target.id,
    action: "APPROVAL_FLIPPED",
    metadata: {
      from: target.approvalStatus,
      to: "REJECTED",
      targetEmail: target.email,
      reason: reason ?? null,
    },
    ip: auditCtx.ip,
    userAgent: auditCtx.userAgent,
  });
  // Bump tokenVersion so any session the rejected professor still has
  // open is invalidated on next data-access call.
  await db.user.update({
    where: { id: target.id },
    data: { tokenVersion: { increment: 1 } },
  });

  try {
    const provider = getEmailProvider();
    await provider.send({
      to: target.email,
      ...professorRejectedEmail(target.name, reason),
    });
  } catch (err) {
    logger.error("Failed to send professor-rejected email", {
      professorId: target.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return NextResponse.json({ ok: true, user: updated });
}
