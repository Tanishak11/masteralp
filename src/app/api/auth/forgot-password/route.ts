import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api-utils";
import { rateLimit } from "@/lib/rate-limit";
import { getEmailProvider } from "@/lib/email/provider";
import { passwordResetEmail } from "@/lib/email/templates";
import { logger } from "@/lib/logger";

const forgotSchema = z.object({
  email: z.email(),
});

const BASE_URL = process.env.NEXTAUTH_URL || "http://localhost:3000";
const TOKEN_EXPIRY_MS = 60 * 60 * 1000; // 1 hour

export async function POST(req: Request) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const limit = rateLimit(`forgot-password:${ip}`, 5, 15 * 60 * 1000);
    if (!limit.success) {
      return apiError("Too many requests", 429);
    }

    const body = await req.json();
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "If that email is registered, you will receive a reset link." });
    }

    const { email } = parsed.data;

    const user = await db.user.findUnique({ where: { email } });

    if (user) {
      const token = crypto.randomBytes(32).toString("hex");
      const expires = new Date(Date.now() + TOKEN_EXPIRY_MS).toISOString();

      const currentPrefs = (user.preferences as Record<string, unknown>) ?? {};
      await db.user.update({
        where: { id: user.id },
        data: {
          preferences: {
            ...currentPrefs,
            passwordResetToken: token,
            passwordResetExpires: expires,
          },
        },
      });

      const resetUrl = `${BASE_URL}/reset-password?token=${token}`;
      const emailContent = passwordResetEmail(user.name, resetUrl);

      const provider = getEmailProvider();
      await provider.send({
        to: user.email,
        ...emailContent,
      });

      logger.info("Password reset email sent", { userId: user.id });
    }

    return NextResponse.json({ message: "If that email is registered, you will receive a reset link." });
  } catch (error) {
    logger.error("Forgot password error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ message: "If that email is registered, you will receive a reset link." });
  }
}
