import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/**
 * Server-only helper: gate a Server Component on MASTERALP_STAFF role.
 *
 *   - no session          → redirect to /login
 *   - role != STAFF        → redirect to / (the dashboard router handles rest)
 *   - role == STAFF        → return session
 *
 * Parallel to {@link requireApproved} / {@link requirePaid}. Intended for use
 * at the top of every Server Component under `src/app/ops/**`.
 */
export async function requireOpsStaff() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  if (session.user.role !== "MASTERALP_STAFF") {
    redirect("/");
  }
  return session;
}
