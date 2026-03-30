import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isLoggedIn = !!req.auth;
  const role = (req.auth?.user as Record<string, unknown> | undefined)?.role as string | undefined;

  const isAuthPage = pathname === "/login" || pathname === "/register";
  const isPublicPage = pathname === "/" || isAuthPage;
  const isApiRoute = pathname.startsWith("/api");

  if (isApiRoute) return NextResponse.next();

  if (isAuthPage && isLoggedIn) {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  if (!isPublicPage && !isLoggedIn) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  if (pathname === "/dashboard" && isLoggedIn) {
    if (role === "PROFESSOR" || role === "TEACHING_ASSISTANT") {
      return NextResponse.redirect(new URL("/professor/overview", req.url));
    }
    if (role === "STUDENT") {
      return NextResponse.redirect(new URL("/student/dashboard", req.url));
    }
    if (role === "UNIVERSITY_ADMIN") {
      return NextResponse.redirect(new URL("/admin/overview", req.url));
    }
  }

  if (pathname.startsWith("/professor") && role !== "PROFESSOR" && role !== "TEACHING_ASSISTANT") {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  if (pathname.startsWith("/student") && role !== "STUDENT") {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public).*)"],
};
