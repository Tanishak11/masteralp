/**
 * Phase 16 — POST /api/student/profile/handle
 *
 * Body: `{ handle }`. Sets / updates the calling user's portfolio
 * handle (`/u/<handle>`). Validates uniqueness + format. Returns 409
 * on conflict.
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { isValidHandle } from "@/lib/types/credentials";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  handle: z
    .string()
    .min(3)
    .max(30)
    .refine(isValidHandle, "Use 3–30 chars: a–z, 0–9, hyphens, no leading/trailing hyphen"),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid handle", details: parsed.error.issues },
      { status: 400 },
    );
  }

  // Uniqueness check (case-insensitive — handles are stored lowercase).
  const handle = parsed.data.handle.toLowerCase();
  const conflict = await db.user.findFirst({
    where: {
      handle,
      NOT: { id: session.user.id },
    },
    select: { id: true },
  });
  if (conflict) {
    return NextResponse.json(
      { error: "That handle is taken" },
      { status: 409 },
    );
  }

  const me = await db.user.findUnique({
    where: { id: session.user.id },
    select: { handle: true },
  });
  const previousHandle = me?.handle ?? null;

  await db.user.update({
    where: { id: session.user.id },
    data: { handle },
  });

  try {
    await db.learningEvent.create({
      data: {
        type: "PORTFOLIO_HANDLE_SET",
        userId: session.user.id,
        payload: { handle, previousHandle },
      },
    });
  } catch (err) {
    logger.warn("PORTFOLIO_HANDLE_SET event failed", {
      userId: session.user.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return NextResponse.json({ ok: true, handle });
}
