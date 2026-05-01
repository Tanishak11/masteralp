// UX Wave 6 — Professor voice/camera redirects to settings index.
// Professors don't have live capture surfaces in W6; the SettingsNav
// for professors omits this tab, but we keep this route as a redirect
// so deep links don't 404.
import { redirect } from "next/navigation";

export default function ProfessorVoiceCameraSettings() {
  redirect("/professor/settings/account");
}
