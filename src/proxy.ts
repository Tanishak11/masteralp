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

  const isAuthPage =
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/verify-email";
  // Dedicated staff login lives separately from the customer /login.
  const isOpsAuthPage = pathname === "/ops/login";
  // /logout is the stale-JWT escape hatch: reached from requirePaid /
  // requireApproved when the session points at a deleted user. Must be
  // fully public so the middleware doesn't bounce a logged-in-but-
  // orphaned session away before its client-side signOut runs.
  const isLogoutPage = pathname === "/logout";
  // Marketing surfaces — unauthenticated visitors must be able to reach
  // these to learn about the product before signing up.
  // /demo is the public sandbox the homepage CTA promises ("no login, no
  // setup"); the route is fixture-driven (no DB, no LLM), so it stays
  // public. /agents is the council transparency page linked from the demo.
  const isMarketingPage =
    pathname === "/features" ||
    pathname === "/for-professors" ||
    pathname === "/for-students" ||
    pathname === "/pricing" ||
    pathname === "/security" ||
    pathname === "/contact" ||
    pathname === "/offline" ||
    pathname === "/demo" ||
    pathname === "/agents" ||
    pathname === "/privacy" ||
    pathname === "/terms";
  const isPublicPage =
    pathname === "/" ||
    isAuthPage ||
    isOpsAuthPage ||
    isMarketingPage ||
    isLogoutPage;
  const isOnboarding = pathname === "/onboarding";
  const isApiRoute = pathname.startsWith("/api");

  const rid = req.headers.get("x-request-id") || requestId();

  if (isApiRoute) {
    const res = NextResponse.next();
    res.headers.set("x-request-id", rid);
    return res;
  }

  // Customer auth pages: signed-in users already have a home; send them there.
  // Staff should never pass through the customer /login; bounce them to /ops/login.
  if (isAuthPage && isLoggedIn) {
    if (role === "MASTERALP_STAFF") {
      return NextResponse.redirect(new URL("/ops/login", req.url));
    }
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  // Staff login page: if already staff-authenticated, go to /ops.
  // If logged in as a non-staff role, ignore and treat as unauth (they
  // can use the form to sign in with their staff creds — or bounce to /).
  if (isOpsAuthPage && isLoggedIn && role === "MASTERALP_STAFF") {
    return NextResponse.redirect(new URL("/ops", req.url));
  }

  if (isOnboarding && isLoggedIn) {
    return NextResponse.next();
  }

  if (!isPublicPage && !isLoggedIn) {
    // /ops requires the dedicated staff login, not the customer one.
    if (pathname.startsWith("/ops")) {
      return NextResponse.redirect(new URL("/ops/login", req.url));
    }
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
    if (role === "MASTERALP_STAFF") {
      return NextResponse.redirect(new URL("/ops", req.url));
    }
  }

  if (pathname.startsWith("/professor") && role !== "PROFESSOR" && role !== "TEACHING_ASSISTANT") {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  if (pathname.startsWith("/student") && role !== "STUDENT") {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  // /admin is UNIVERSITY_ADMIN only — MASTERALP_STAFF does not get a tenant
  // admin's view (separate trust boundary). Staff should use /ops.
  if (pathname.startsWith("/admin") && role !== "UNIVERSITY_ADMIN") {
    if (role === "MASTERALP_STAFF") {
      return NextResponse.redirect(new URL("/ops", req.url));
    }
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  // /ops is MASTERALP_STAFF only — even UNIVERSITY_ADMIN can't see it.
  // Non-staff callers get sent to /ops/login (not /dashboard) so the
  // tool is discoverable and a visible "staff only" sign-in is shown
  // rather than silently bouncing them back to their own dashboard.
  if (pathname.startsWith("/ops") && !isOpsAuthPage && role !== "MASTERALP_STAFF") {
    return NextResponse.redirect(new URL("/ops/login", req.url));
  }

  const res = NextResponse.next();
  res.headers.set("x-request-id", rid);
  return res;
});

export const config = {
  // Exclude every Next internal route AND any path that has a file
  // extension (logos, icons, manifests, robots.txt, sitemap.xml, OG
  // images, fonts, source maps, etc.). The previous matcher only excluded
  // the literal `public` segment, but assets under `public/` are served
  // at the URL root — so `/logo-horizontal.png` was passing through
  // middleware and 307-redirecting to /login for unauthenticated users.
  matcher: [
    "/((?!_next/static|_next/image|_next/data|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|.*\\..*).*)",
  ],
};
