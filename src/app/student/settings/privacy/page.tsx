import { PauseAtlasSwitch } from "@/components/privacy/PauseAtlasSwitch";
import { RetentionControls } from "@/components/privacy/RetentionControls";
import { WhatAtlasSawPanel } from "@/components/privacy/WhatAtlasSawPanel";

/** UX Wave 6 — Privacy settings (mirrors /student/privacy). */
export default function PrivacySettings() {
  return (
    <div className="space-y-5">
      <PauseAtlasSwitch />
      <RetentionControls />
      <WhatAtlasSawPanel />
    </div>
  );
}
