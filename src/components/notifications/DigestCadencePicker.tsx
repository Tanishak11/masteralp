"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 6 — Digest cadence picker.
 *
 * Off / daily / weekly. Drives the once-a-day or once-a-week rollup
 * email (separate from event-driven nudges). Independent from
 * per-stream toggles.
 */
export function DigestCadencePicker() {
  const { preferences, update } = usePreferences();
  if (!preferences) return null;
  return (
    <section className="rounded-pebble border border-border bg-surface-elevated p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-ink-strong">Digest cadence</h3>
          <p className="text-sm text-ink-muted mt-0.5">
            How often to ship the rollup email — separate from event nudges.
          </p>
        </div>
        <Select
          value={preferences.notification.digestCadence}
          onValueChange={(v) =>
            update({ notification: { digestCadence: v as "off" | "daily" | "weekly" } })
          }
        >
          <SelectTrigger className="w-[140px] rounded-pill">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="off">Off</SelectItem>
            <SelectItem value="daily">Daily</SelectItem>
            <SelectItem value="weekly">Weekly</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </section>
  );
}
