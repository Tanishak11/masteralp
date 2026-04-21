import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

/** Mirrors isEmailVerified() in src/lib/auth.ts (kept private there to
 *  avoid pulling NextAuth's edge-incompatible imports into this route). */
function isEmailVerified(prefs: unknown): boolean {
  if (!prefs || typeof prefs !== "object") return false;
  const p = prefs as Record<string, unknown>;
  return typeof p.emailVerifiedAt === "string" && p.emailVerifiedAt.length > 0;
}

// Tiny helper used by the login page to disambiguate between "wrong
// password" and "right password but email not verified". NextAuth v5's
// signIn(... { redirect: false }) collapses both into a generic error,
// which makes it impossible to render the "resend verification" panel
// from the credentials response alone.
//
// To avoid leaking account-existence: returns `{ unverified: true }`
// ONLY when the password matches AND the email is unverified. Every
// other case (wrong email, wrong password, already verified) returns
// `{ unverified: false }`. So an attacker probing this endpoint learns
// nothing they couldn't learn from /api/auth/signin.
//
// Rate-limited the same as the resend endpoint to stop abuse.

const schema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const limit = rateLimit(`check-verified:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.success) {
      return NextResponse.json({ unverified: false });
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ unverified: false });
    }

    const user = await db.user.findUnique({
      where: { email: parsed.data.email },
    });
    if (!user) return NextResponse.json({ unverified: false });

    const isValid = await bcrypt.compare(
      parsed.data.password,
      user.passwordHash
    );
    if (!isValid) return NextResponse.json({ unverified: false });

    return NextResponse.json({ unverified: !isEmailVerified(user.preferences) });
  } catch {
    return NextResponse.json({ unverified: false });
  }
}
