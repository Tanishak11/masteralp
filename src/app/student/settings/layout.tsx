import { SettingsNav } from "@/components/settings/SettingsNav";
import { PageHeader } from "@/components/layout/page-header";

/**
 * UX Wave 6 — Student settings layout.
 *
 * Two-column shell: left rail SettingsNav + right pane with the
 * active sub-section. On mobile the rail collapses to a horizontal
 * scrollable strip at the top.
 */
export default function StudentSettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Account, privacy, notifications, accessibility — everything personal."
      />
      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6">
        <aside className="md:sticky md:top-6 md:self-start md:max-h-[calc(100vh-7rem)] md:overflow-y-auto md:pr-2">
          <SettingsNav basePath="/student/settings" />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
