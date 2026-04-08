import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api-utils";
import { rateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";

const verifySchema = z.object({
  token: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const limit = rateLimit(`verify-email:${ip}`, 10, 60_000);
    if (!limit.success) {
      return apiError("Too many requests", 429);
    }

    const body = await req.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return apiError("Invalid token", 400);
    }

    const { token } = parsed.data;

    const user = await db.user.findFirst({
      where: {
        preferences: {
          path: ["emailVerificationToken"],
          equals: token,
        },
      },
    });

    if (!user) {
      return apiError("Invalid or expired verification link", 400);
    }

    const prefs = (user.preferences as Record<string, unknown> | null) ?? {};
    const expiresStr = prefs.emailVerificationExpires as string | undefined;

    if (!expiresStr || new Date(expiresStr) < new Date()) {
      return apiError("Invalid or expired verification link", 400);
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const {
      emailVerificationToken: _t,
      emailVerificationExpires: _e,
      ...rest
    } = prefs;

    const cleanPrefs: Record<string, unknown> = {
      ...rest,
      emailVerifiedAt: new Date().toISOString(),
    };

    await db.user.update({
      where: { id: user.id },
      data: {
        preferences: JSON.parse(JSON.stringify(cleanPrefs)),
      },
    });

    logger.info("Email verified", { userId: user.id });

    return NextResponse.json({ message: "Email verified successfully." });
  } catch (error) {
    logger.error("Verify email error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return apiError("Internal server error", 500);
  }
}
