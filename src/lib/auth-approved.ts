import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * Server-only helper: ensures the caller is logged in AND has been admin-approved.
 *
 * Scope: currently only PROFESSOR role is gated on approval. STUDENT, TA, and
 * UNIVERSITY_ADMIN are all treated as approved automatically (they're either
 * self-service-eligible or already trusted by the institution).
 *
 * Access rules:
 *   - no session          → redirect to /login
 *   - non-PROFESSOR role  → pass through
 *   - approvalStatus APPROVED → allowed
 *   - approvalStatus PENDING  → redirect to /pending-approval
 *   - approvalStatus REJECTED → redirect to /approval-rejected
 *
 * Compose with {@link requirePaid} in role-landing layouts. Approval is the
 * FIRST gate (before billing) so pending professors don't get charged before
 * they're allowed in.
 */
export async function requireApproved() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  // Only professors are gated on approval today.
  if (session.user.role !== "PROFESSOR") {
    return session;
  }

  // Fresh DB read — approval flips any time an admin clicks the button, and
  // the JWT is cached for the session lifetime.
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { approvalStatus: true },
  });
  // JWT still valid but the DB row it points at is gone. Redirecting to
  // /login would loop (middleware bounces logged-in sessions back to
  // /dashboard). /logout force-clears the cookie first.
  if (!user) redirect("/logout");

  if (user.approvalStatus === "PENDING") {
    redirect("/pending-approval");
  }
  if (user.approvalStatus === "REJECTED") {
    redirect("/approval-rejected");
  }

  return session;
}
