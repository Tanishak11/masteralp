import { redirect } from "next/navigation";

/**
 * UX Wave 6 — Settings index → Account.
 *
 * The shell handles top-level chrome; this index simply forwards to
 * the first section so the URL is always specific.
 */
export default function StudentSettingsIndex() {
  redirect("/student/settings/account");
}
