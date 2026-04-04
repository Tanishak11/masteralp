import type { NextAuthConfig } from "next-auth";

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
        token.role = (user as unknown as Record<string, unknown>).role as string;
        token.universityId = (user as unknown as Record<string, unknown>).universityId as string | null;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id as string;
      (session.user as unknown as Record<string, unknown>).role = token.role;
      (session.user as unknown as Record<string, unknown>).universityId = token.universityId;
      return session;
    },
  },
};
