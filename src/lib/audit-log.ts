import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * Append-only audit-log helper (audit 2026-05, P1-2).
 *
 * Use this anywhere a security-relevant action happens — sign-in,
 * password change, role grant/revoke, approval flip, force-logout,
 * material delete, retake approval, etc. Failures to write are logged
 * but never thrown — the audit log must not block the underlying
 * operation.
 *
 * Convention: `action` is UPPER_SNAKE_CASE; `entity` is the noun
 * (USER, COURSE, MATERIAL, ATTEMPT). `entityId` references the
 * subject of the action, not the actor. Put structured detail in
 * `metadata`; the logger redactor catches plaintext secret-looking
 * keys but raw JSON here is stored verbatim — don't include passwords
 * or tokens.
 */
export interface AuditEvent {
  actorId?: string | null;
  actorRole?:
    | "STUDENT"
    | "PROFESSOR"
    | "TEACHING_ASSISTANT"
    | "UNIVERSITY_ADMIN"
    | "MASTERALP_STAFF"
    | null;
  entity: string;
  entityId?: string | null;
  action: string;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
}

export async function recordAuditEvent(event: AuditEvent): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        actorId: event.actorId ?? null,
        actorRole: event.actorRole ?? null,
        entity: event.entity,
        entityId: event.entityId ?? null,
        action: event.action,
        metadata:
          event.metadata && Object.keys(event.metadata).length > 0
            ? (event.metadata as object)
            : undefined,
        ip: event.ip ?? null,
        userAgent: event.userAgent ?? null,
      },
    });
  } catch (err) {
    // Never throw — auth must work even if the audit log is offline.
    logger.warn("audit-log: write failed", {
      action: event.action,
      entity: event.entity,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Extract IP + UA from a Request header bag. Cloud Run sets these. */
export function auditCtxFromRequest(req: Request): {
  ip: string | null;
  userAgent: string | null;
} {
  return {
    ip:
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      req.headers.get("x-real-ip") ??
      null,
    userAgent: req.headers.get("user-agent") ?? null,
  };
}
