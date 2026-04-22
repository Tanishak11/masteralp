import { redirect } from "next/navigation";
import { requirePaid } from "@/lib/auth-paid";
import { requireApproved } from "@/lib/auth-approved";

/**
 * Post-login redirector.
 *
 * Runs the approval + paywall checks on the server (not client) so pending
 * or unpaid users never flash their role's dashboard before being routed
 * to /pending-approval or /billing.
 */
export default async function DashboardPage() {
  // Approval first — if a pending professor lands here, we send them to
  // /pending-approval instead of /billing. Wouldn't be fair to take their
  // card before we've cleared them.
  await requireApproved();
  const session = await requirePaid();
  const role = session.user.role;

  if (role === "PROFESSOR" || role === "TEACHING_ASSISTANT") {
    redirect("/professor/overview");
  }
  if (role === "STUDENT") {
    redirect("/student/dashboard");
  }
  if (role === "UNIVERSITY_ADMIN") {
    redirect("/admin/overview");
  }
  if (role === "MASTERALP_STAFF") {
    redirect("/ops");
  }
  redirect("/login");
}
