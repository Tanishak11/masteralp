import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe NextAuth config — used by middleware (`src/proxy.ts`) and
 * the customer login page. No DB calls allowed here; the heavy
 * authorize() flow lives in `src/lib/auth.ts`.
 *
 * `tokenVersion` is baked into the JWT at sign-in (audit 2026-05,
 * P0-11) so server-side data routes (`requireAuth`) can invalidate
 * stale tokens against the User row. Middleware does NOT verify
 * tokenVersion against the DB on every request — that would be
 * prohibitive on Edge. The token is bounced when it's actually used
 * to access protected data.
 */
export const authConfig: NextAuthConfig = {
  trustHost: true,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        const record = user as unknown as Record<string, unknown>;
        token.role = record.role as string;
        token.universityId = record.universityId as string | null;
        token.tokenVersion =
          typeof record.tokenVersion === "number"
            ? (record.tokenVersion as number)
            : 0;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id as string;
      const sessionUser = session.user as unknown as Record<string, unknown>;
      sessionUser.role = token.role;
      sessionUser.universityId = token.universityId;
      sessionUser.tokenVersion =
        typeof token.tokenVersion === "number" ? token.tokenVersion : 0;
      return session;
    },
  },
};
