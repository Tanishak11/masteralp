import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { Session } from "next-auth";

export function apiError(message: string, status: number = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function unauthorized() {
  return apiError("Unauthorized", 401);
}

export function forbidden(message = "Forbidden") {
  return apiError(message, 403);
}

export function notFound(message = "Not found") {
  return apiError(message, 404);
}

export function tooManyRequests() {
  return apiError("Too many requests", 429);
}

type Role =
  | "STUDENT"
  | "PROFESSOR"
  | "TEACHING_ASSISTANT"
  | "UNIVERSITY_ADMIN"
  | "MASTERALP_STAFF";

interface AuthResult {
  session: Session;
  userId: string;
}

export async function requireAuth(
  ...roles: Role[]
): Promise<AuthResult | NextResponse> {
  const session = await auth();
  if (!session?.user) {
    return unauthorized();
  }
  if (roles.length > 0 && !roles.includes(session.user.role as Role)) {
    return forbidden("Insufficient permissions");
  }

  // 2026-05 audit P0-11: tokenVersion gate. After password reset, role
  // change, or admin force-logout, we increment User.tokenVersion. Any
  // JWT issued before that increment carries a stale value and is now
  // rejected at the data-access layer (middleware skips this check on
  // Edge to keep navigation cheap). One indexed PK lookup per request.
  // Both sides coerce nullish→0 so older tokens (issued before the
  // field existed) and unit-test mocks that omit the column don't
  // 401 spuriously.
  const tokenVersion = session.user.tokenVersion ?? 0;
  try {
    const fresh = await db.user.findUnique({
      where: { id: session.user.id! },
      select: { tokenVersion: true, deletedAt: true },
    });
    if (!fresh || fresh.deletedAt) {
      return unauthorized();
    }
    const fresh_tokenVersion = (fresh as { tokenVersion?: number | null }).tokenVersion ?? 0;
    if (fresh_tokenVersion !== tokenVersion) {
      return apiError("Session invalidated — please sign in again.", 401);
    }
  } catch (err) {
    logger.warn("tokenVersion check failed; allowing request", {
      userId: session.user.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return { session, userId: session.user.id! };
}

export function isErrorResponse(
  result: AuthResult | NextResponse
): result is NextResponse {
  return result instanceof NextResponse;
}

export async function parseBody<T>(
  req: Request,
  schema: { parse: (data: unknown) => T }
): Promise<T | NextResponse> {
  try {
    const body = await req.json();
    return schema.parse(body);
  } catch (err: unknown) {
    if (err && typeof err === "object" && "issues" in err) {
      const issues = (err as { issues: { message: string }[] }).issues;
      const message = issues.map((i) => i.message).join(", ");
      return apiError(`Validation error: ${message}`, 422);
    }
    return apiError("Invalid request body", 400);
  }
}
