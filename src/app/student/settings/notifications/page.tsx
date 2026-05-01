import { StreamToggle } from "@/components/notifications/StreamToggle";
import { ChannelToggle } from "@/components/notifications/ChannelToggle";
import { QuietHoursPicker } from "@/components/notifications/QuietHoursPicker";
import { DigestCadencePicker } from "@/components/notifications/DigestCadencePicker";

/** UX Wave 6 — Notifications settings tab. Same surface as
 * /student/notifications but inside the settings shell. */
export default function NotificationsSettings() {
  return (
    <div className="space-y-5">
      <StreamToggle />
      <ChannelToggle />
      <QuietHoursPicker />
      <DigestCadencePicker />
    </div>
  );
}
