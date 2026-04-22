import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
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
