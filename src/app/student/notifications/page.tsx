import { PageHeader } from "@/components/layout/page-header";
import { StreamToggle } from "@/components/notifications/StreamToggle";
import { ChannelToggle } from "@/components/notifications/ChannelToggle";
import { QuietHoursPicker } from "@/components/notifications/QuietHoursPicker";
import { DigestCadencePicker } from "@/components/notifications/DigestCadencePicker";

/**
 * UX Wave 6 — Top-level notifications center.
 *
 * Same controls as Settings → Notifications, surfaced as its own
 * destination so the bell + cmd-K can land here directly. Each
 * control persists into User.preferences.
 */
export default function StudentNotificationsPage() {
  return (
    <div className="space-y-5 max-w-3xl">
      <PageHeader
        title="Notifications"
        description="Streams, channels, quiet hours, digest cadence — your peace of mind."
      />
      <StreamToggle />
      <ChannelToggle />
      <QuietHoursPicker />
      <DigestCadencePicker />
    </div>
  );
}
