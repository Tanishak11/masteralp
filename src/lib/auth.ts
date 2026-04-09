import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { db } from "@/lib/db";
import { authConfig } from "@/lib/auth.config";

export type UserRole =
  | "UNIVERSITY_ADMIN"
  | "PROFESSOR"
  | "TEACHING_ASSISTANT"
  | "STUDENT";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name: string;
      email: string;
      role: UserRole;
      universityId: string | null;
    };
  }

  interface User {
    role: UserRole;
    universityId: string | null;
  }
}

/**
 * Email verification enforcement.
 * Set REQUIRE_EMAIL_VERIFICATION=true on production to gate login behind
 * a successful email verification. When off (default), we still write the
 * verification token at registration time — we just don't block sign-in
 * on it. That way the demo accounts keep working and dev iteration is
 * frictionless, while production can enforce it with a single env var.
 *
 * Implementation note: we stash `emailVerifiedAt` inside
 * `User.preferences` (a Json field) rather than a dedicated column to
 * avoid a migration. The register route sets
 * `preferences.emailVerificationToken`; the verify-email route moves that
 * to `preferences.emailVerifiedAt`.
 */
function requireEmailVerification(): boolean {
  const flag = process.env.REQUIRE_EMAIL_VERIFICATION;
  return flag === "true" || flag === "1";
}

function isEmailVerified(prefs: unknown): boolean {
  if (!prefs || typeof prefs !== "object") return false;
  const p = prefs as Record<string, unknown>;
  return typeof p.emailVerifiedAt === "string" && p.emailVerifiedAt.length > 0;
}

/**
 * Thrown (as an Error) from `authorize` when the email is not verified.
 * NextAuth surfaces the message as `?error=<message>` on the sign-in URL.
 */
const EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await db.user.findUnique({
          where: { email: credentials.email as string },
        });

        if (!user) return null;

        const isValid = await compare(
          credentials.password as string,
          user.passwordHash
        );

        if (!isValid) return null;

        // Email verification gate (opt-in via REQUIRE_EMAIL_VERIFICATION).
        if (requireEmailVerification() && !isEmailVerified(user.preferences)) {
          // Throwing here is how NextAuth signals a specific sign-in failure.
          // The login page can read the `error=EMAIL_NOT_VERIFIED` query
          // param to render a "check your inbox" banner with a resend link.
          throw new Error(EMAIL_NOT_VERIFIED);
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role as UserRole,
          universityId: user.universityId,
        };
      },
    }),
  ],
});
