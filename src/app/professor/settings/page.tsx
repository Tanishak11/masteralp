import { redirect } from "next/navigation";

/** UX Wave 6 — Professor settings index → Account. The AI configuration
 * tab lives at /professor/settings/ai. */
export default function ProfessorSettingsIndex() {
  redirect("/professor/settings/account");
}
