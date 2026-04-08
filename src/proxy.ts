import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";

const { auth } = NextAuth(authConfig);

let _counter = 0;
function requestId(): string {
  const ts = Date.now().toString(36);
  const seq = (++_counter % 0xffff).toString(36).padStart(3, "0");
  return `${ts}-${seq}`;
}

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isLoggedIn = !!req.auth;
  const role = (req.auth?.user as Record<string, unknown> | undefined)?.role as string | undefined;

  const isAuthPage = pathname === "/login" || pathname === "/register" || pathname === "/forgot-password" || pathname === "/reset-password" || pathname === "/verify-email";
  const isPublicPage = pathname === "/" || isAuthPage;
  const isOnboarding = pathname === "/onboarding";
  const isApiRoute = pathname.startsWith("/api");

  const rid = req.headers.get("x-request-id") || requestId();

  if (isApiRoute) {
    const res = NextResponse.next();
    res.headers.set("x-request-id", rid);
    return res;
  }

  if (isAuthPage && isLoggedIn) {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  if (isOnboarding && isLoggedIn) {
    return NextResponse.next();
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

  if (pathname.startsWith("/admin") && role !== "UNIVERSITY_ADMIN") {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  const res = NextResponse.next();
  res.headers.set("x-request-id", rid);
  return res;
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public).*)"],
};
