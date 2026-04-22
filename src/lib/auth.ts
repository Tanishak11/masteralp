import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { db } from "@/lib/db";
import { authConfig } from "@/lib/auth.config";

export type UserRole =
  | "UNIVERSITY_ADMIN"
  | "PROFESSOR"
  | "TEACHING_ASSISTANT"
  | "STUDENT"
  | "MASTERALP_STAFF";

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
 *
 * Defaults: ON in production, OFF everywhere else. Set
 * REQUIRE_EMAIL_VERIFICATION explicitly ("true"/"false") to override —
 * useful for forcing it on in a staging deploy, or off for a prod smoke
 * test against seeded accounts.
 *
 * When verification is off we still write the token at registration so
 * flipping the flag later doesn't strand existing users.
 *
 * Implementation note: `emailVerifiedAt` lives inside `User.preferences`
 * (a Json field) rather than a dedicated column to avoid a migration.
 * The register route sets `preferences.emailVerificationToken`; the
 * verify-email route moves that to `preferences.emailVerifiedAt`.
 */
function requireEmailVerification(): boolean {
  const flag = process.env.REQUIRE_EMAIL_VERIFICATION;
  if (flag === "true" || flag === "1") return true;
  if (flag === "false" || flag === "0") return false;
  return process.env.NODE_ENV === "production";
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

        // Archived (soft-deleted) users cannot log in. Return null to
        // surface the same generic "invalid credentials" message rather
        // than leaking that the account exists-but-disabled.
        if (user.deletedAt) return null;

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
