import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * Server-only helper: ensures the caller is logged in AND has access.
 *
 * Access rules:
 *   - UNIVERSITY_ADMIN → always allowed (institutional seats, not per-seat billing)
 *   - paymentStatus PAID or EXEMPT → allowed
 *   - anything else → redirect to /billing
 *   - no session → redirect to /login
 *
 * Use in every role-landing page / layout that should be gated. Returns the
 * session when access is granted so callers can still read the user id, etc.
 */
export async function requirePaid() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  // Admins + MasterAlp staff bypass the paywall.
  if (
    session.user.role === "UNIVERSITY_ADMIN" ||
    session.user.role === "MASTERALP_STAFF"
  ) {
    return session;
  }

  // Check current DB state — the JWT is cached for the session lifetime but
  // paymentStatus can flip any time a webhook fires, so read it fresh.
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { paymentStatus: true },
  });
  // JWT still valid but the DB row it points at is gone (deleted account,
  // dev reset, etc.). Sending them to /login would loop: middleware sees
  // the cookie, bounces back to /dashboard, we land here again. Route
  // through /logout which actually clears the cookie before landing on
  // /login.
  if (!user) redirect("/logout");

  if (user.paymentStatus !== "PAID" && user.paymentStatus !== "EXEMPT") {
    redirect("/billing");
  }

  return session;
}
