import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { logger } from "@/lib/logger";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { apiError, requireAuth, isErrorResponse, tooManyRequests } from "@/lib/api-utils";

const bodySchema = z.object({
  title: z.string().trim().min(4, "Title must be at least 4 characters").max(200),
  description: z.string().trim().min(10, "Description must be at least 10 characters").max(10_000),
  pageUrl: z.string().url().max(2000).optional().nullable(),
  userAgent: z.string().max(500).optional().nullable(),
  route: z.string().max(500).optional().nullable(),
});

/**
 * POST /api/bugs
 *
 * Authenticated endpoint — any logged-in role can file a bug.
 * Rate-limited per user (10 per hour) to prevent flooding.
 * If BUG_AUTO_TRIAGE=true, kicks off AI triage asynchronously (Phase 2).
 */
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { session, userId } = authResult;

  const limit = rateLimit(`bug:${userId}`, 10, 60 * 60 * 1000);
  if (!limit.success) return tooManyRequests();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON body", 400);
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      `Validation error: ${parsed.error.issues.map((i) => i.message).join(", ")}`,
      422,
    );
  }

  const { title, description, pageUrl, userAgent, route } = parsed.data;

  try {
    const bug = await db.bugReport.create({
      data: {
        reporterId: userId,
        reporterRole: session.user.role as "STUDENT" | "PROFESSOR" | "TEACHING_ASSISTANT" | "UNIVERSITY_ADMIN",
        title,
        description,
        pageUrl: pageUrl ?? "",
        userAgent: userAgent ?? null,
        route: route ?? null,
      },
      select: { id: true },
    });

    logger.info("Bug report filed", {
      bugId: bug.id,
      reporterId: userId,
      role: session.user.role,
    });

    // Optional: fire-and-forget AI triage (Phase 2). Wired in Phase 2 once
    // the triage endpoint exists.
    if (process.env.BUG_AUTO_TRIAGE === "true") {
      const origin = req.headers.get("origin") ?? process.env.NEXTAUTH_URL ?? "";
      if (origin) {
        void fetch(`${origin}/api/admin/bugs/${bug.id}/triage`, {
          method: "POST",
          headers: { cookie: req.headers.get("cookie") ?? "" },
        }).catch((err) => {
          logger.warn("Auto-triage dispatch failed", { bugId: bug.id, error: String(err) });
        });
      }
    }

    return NextResponse.json({ id: bug.id }, { status: 201 });
  } catch (err) {
    logger.error("Bug report create failed", {
      error: err instanceof Error ? err.message : String(err),
      userId,
    });
    return apiError("Failed to file bug report", 500);
  }
}

/**
 * GET /api/bugs
 *
 * Returns the caller's own bug reports (most recent 50).
 * Admins get everything via /api/admin/bugs instead.
 */
export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const bugs = await db.bugReport.findMany({
    where: { reporterId: userId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      title: true,
      status: true,
      priority: true,
      category: true,
      createdAt: true,
      prUrl: true,
    },
  });

  return NextResponse.json({ bugs });
}
