import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse, apiError, notFound } from "@/lib/api-utils";
import { getEmailProvider } from "@/lib/email/provider";
import { professorApprovedEmail } from "@/lib/email/templates";
import { logEvent } from "@/lib/services/events";
import { recordAuditEvent, auditCtxFromRequest } from "@/lib/audit-log";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await requireAuth("UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;

  const { id } = await params;
  if (!id) return apiError("Missing professor id", 400);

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
  if (target.approvalStatus === "APPROVED") {
    return apiError("Professor is already approved", 409);
  }

  const updated = await db.user.update({
    where: { id },
    data: {
      approvalStatus: "APPROVED",
      approvalActedAt: new Date(),
      approvalActedBy: authResult.userId,
      approvalReason: null,
    },
    select: { id: true, approvalStatus: true, approvalActedAt: true },
  });

  // Audit-log: survives even if the email send fails below.
  await logEvent({
    type: "PROFESSOR_APPROVED",
    userId: authResult.userId,
    payload: {
      professorId: target.id,
      professorEmail: target.email,
      previousStatus: target.approvalStatus,
    },
  });
  // 2026-05 audit P1-2: structured AuditLog row alongside the legacy
  // logEvent call. Both are kept until /admin/audit fully migrates.
  const auditCtx = auditCtxFromRequest(req);
  await recordAuditEvent({
    actorId: authResult.userId,
    actorRole: "UNIVERSITY_ADMIN",
    entity: "USER",
    entityId: target.id,
    action: "APPROVAL_FLIPPED",
    metadata: {
      from: target.approvalStatus,
      to: "APPROVED",
      targetEmail: target.email,
    },
    ip: auditCtx.ip,
    userAgent: auditCtx.userAgent,
  });
  // The approval mints an authoritative session-state change. Bump
  // tokenVersion so any older JWT (issued while the user was PENDING
  // and pre-paywall) is forced through a fresh login.
  await db.user.update({
    where: { id: target.id },
    data: { tokenVersion: { increment: 1 } },
  });

  // Best-effort "you're approved" email. Don't block the admin action on it.
  try {
    const provider = getEmailProvider();
    await provider.send({
      to: target.email,
      ...professorApprovedEmail(target.name),
    });
  } catch (err) {
    logger.error("Failed to send professor-approved email", {
      professorId: target.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return NextResponse.json({ ok: true, user: updated });
}
