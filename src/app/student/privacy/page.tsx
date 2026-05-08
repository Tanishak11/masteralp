import { PageHeader } from "@/components/layout/page-header";
import { PauseAtlasSwitch } from "@/components/privacy/PauseAtlasSwitch";
import { RetentionControls } from "@/components/privacy/RetentionControls";
import { WhatAtlasSawPanel } from "@/components/privacy/WhatAtlasSawPanel";

/**
 * UX Wave 6 — Top-level student privacy page.
 *
 * Three sections: Pause Atlas master switch, retention controls, and
 * "What Atlas saw" recent observations feed. Mirrored at
 * /student/settings/privacy via re-export so the settings shell can
 * link to it without duplicating components.
 */
export default function StudentPrivacyPage() {
  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="Privacy"
        description="What Atlas sees, how long it keeps it, and the master switch to pause everything."
      />
      <PauseAtlasSwitch />
      <RetentionControls />
      <WhatAtlasSawPanel />
    </div>
  );
}
