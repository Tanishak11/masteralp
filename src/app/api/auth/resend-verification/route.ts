import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api-utils";
import { rateLimit } from "@/lib/rate-limit";
import { getEmailProvider } from "@/lib/email/provider";
import { verifyEmailEmail } from "@/lib/email/templates";
import { logger } from "@/lib/logger";

const resendSchema = z.object({
  email: z.email(),
});

const BASE_URL = process.env.NEXTAUTH_URL || "http://localhost:3000";
const VERIFY_TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

// Generic success response — never reveal whether an account exists.
const GENERIC_RESPONSE = {
  message:
    "If that email is registered and not yet verified, a new verification link has been sent.",
};

export async function POST(req: Request) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const limit = rateLimit(`resend-verification:${ip}`, 5, 15 * 60 * 1000);
    if (!limit.success) {
      return apiError("Too many requests", 429);
    }

    const body = await req.json();
    const parsed = resendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(GENERIC_RESPONSE);
    }

    const user = await db.user.findUnique({ where: { email: parsed.data.email } });

    if (user) {
      const prefs = (user.preferences as Record<string, unknown> | null) ?? {};
      const alreadyVerified = !!prefs.emailVerifiedAt;

      if (!alreadyVerified) {
        const token = crypto.randomBytes(32).toString("hex");
        const expires = new Date(Date.now() + VERIFY_TOKEN_EXPIRY_MS).toISOString();

        await db.user.update({
          where: { id: user.id },
          data: {
            preferences: JSON.parse(
              JSON.stringify({
                ...prefs,
                emailVerificationToken: token,
                emailVerificationExpires: expires,
              })
            ),
          },
        });

        const verifyUrl = `${BASE_URL}/verify-email?token=${token}`;
        const provider = getEmailProvider();
        await provider.send({
          to: user.email,
          ...verifyEmailEmail(user.name, verifyUrl),
        });

        logger.info("Verification email resent", { userId: user.id });
      }
    }

    return NextResponse.json(GENERIC_RESPONSE);
  } catch (error) {
    logger.error("Resend verification error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(GENERIC_RESPONSE);
  }
}
