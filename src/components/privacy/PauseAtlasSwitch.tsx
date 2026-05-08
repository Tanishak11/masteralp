"use client";

import { Switch } from "@/components/ui/switch";
import { Pause, Play } from "lucide-react";
import { usePreferences } from "@/hooks/use-preferences";
import { announce } from "@/components/layout/sr-announcer";

/**
 * UX Wave 6 — Pause Atlas master switch.
 *
 * When on:
 *  - DirectorTick generation is suppressed (read-side check in the
 *    nudges / planning services via `getPreferences().privacy.pauseAtlas`).
 *  - Notification dispatch returns "atlas-paused" reason
 *    (`isNotificationAllowed` enforces this).
 *  - Coach marks suspend.
 *  - Existing data is preserved; nothing new is generated.
 */
export function PauseAtlasSwitch() {
  const { preferences, update } = usePreferences();
  const paused = preferences?.privacy.pauseAtlas ?? false;

  return (
    <section
      className="rounded-pebble border border-border bg-surface-elevated p-5"
      data-coach-mark="settings-privacy"
    >
      <div className="flex items-start gap-4">
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-tile ${
            paused ? "bg-momentum-soft text-momentum-deep" : "bg-progress-soft text-progress-deep"
          }`}
        >
          {paused ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-ink-strong">
            {paused ? "Atlas is paused." : "Atlas is active."}
          </h3>
          <p className="mt-1 text-sm text-ink leading-relaxed">
            {paused
              ? "Nudges are silent and the planning loop is stopped. Your data is preserved; nothing new is generated. Flip back when you're ready."
              : "Atlas is planning your week, picking your next mission, and watching for signals worth a nudge. You can pause it any time."}
          </p>
        </div>
        <Switch
          checked={paused}
          onCheckedChange={(checked: boolean) => {
            update({ privacy: { pauseAtlas: checked } });
            announce(checked ? "Atlas paused" : "Atlas resumed");
          }}
          aria-label="Pause Atlas"
        />
      </div>
    </section>
  );
}
