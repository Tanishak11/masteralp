import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { apiError } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

const resetSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = resetSchema.safeParse(body);
    if (!parsed.success) {
      const message = parsed.error.issues.map((i) => i.message).join(", ");
      return apiError(`Validation error: ${message}`, 422);
    }

    const { token, password } = parsed.data;

    const user = await db.user.findFirst({
      where: {
        preferences: {
          path: ["passwordResetToken"],
          equals: token,
        },
      },
    });

    if (!user) {
      return apiError("Invalid or expired reset token", 400);
    }

    const prefs = user.preferences as Record<string, unknown> | null;
    const expiresStr = prefs?.passwordResetExpires as string | undefined;

    if (!expiresStr || new Date(expiresStr) < new Date()) {
      return apiError("Invalid or expired reset token", 400);
    }

    const passwordHash = await hash(password, 12);

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordResetToken: _token, passwordResetExpires: _expires, ...cleanPrefs } =
      (prefs ?? {}) as Record<string, unknown>;

    await db.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        preferences: Object.keys(cleanPrefs).length > 0
          ? JSON.parse(JSON.stringify(cleanPrefs))
          : null,
      },
    });

    logger.info("Password reset successful", { userId: user.id });

    return NextResponse.json({ message: "Password has been reset successfully." });
  } catch (error) {
    logger.error("Reset password error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return apiError("Internal server error", 500);
  }
}
