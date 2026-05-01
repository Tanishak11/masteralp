import { SettingsNav } from "@/components/settings/SettingsNav";
import { PageHeader } from "@/components/layout/page-header";
import { Brain } from "lucide-react";

/** UX Wave 6 — Professor settings shell. Mirrors student layout
 * but omits Voice + Camera (no live capture surfaces) and adds an
 * AI Configuration tab for professor-only options. */
export default function ProfessorSettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Account, notifications, accessibility, AI provider — everything personal."
      />
      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6">
        <aside className="md:sticky md:top-6 md:self-start md:max-h-[calc(100vh-7rem)] md:overflow-y-auto md:pr-2">
          <SettingsNav
            basePath="/professor/settings"
            hideVoiceCamera
            extraItems={[
              { href: "/professor/settings/ai", label: "AI", icon: Brain },
            ]}
          />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
