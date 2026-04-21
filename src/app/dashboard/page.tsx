import { redirect } from "next/navigation";
import { requirePaid } from "@/lib/auth-paid";

/**
 * Post-login redirector.
 *
 * Runs the paywall check on the server (not client) so unpaid users never
 * flash their role's dashboard before being routed to /billing.
 */
export default async function DashboardPage() {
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
  redirect("/login");
}
