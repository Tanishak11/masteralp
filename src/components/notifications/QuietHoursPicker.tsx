"use client";

import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/hooks/use-preferences";
import { formatMinuteAsClock, parseClockToMinute } from "@/lib/services/preferences-shared";

/**
 * UX Wave 6 — Quiet-hours picker.
 *
 * Toggle + start/end timepickers. Server-side, the values are minutes
 * since midnight (0–1439); the input renders HH:MM and converts.
 */
export function QuietHoursPicker() {
  const { preferences, update } = usePreferences();
  if (!preferences) return null;
  const qh = preferences.notification.quietHours;

  return (
    <section className="rounded-pebble border border-border bg-surface-elevated p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-ink-strong">Quiet hours</h3>
          <p className="text-sm text-ink-muted mt-0.5">
            I won&apos;t ping you between these times.
          </p>
        </div>
        <Switch
          checked={qh.enabled}
          onCheckedChange={(checked: boolean) =>
            update({ notification: { quietHours: { enabled: checked } } })
          }
          aria-label="Enable quiet hours"
        />
      </div>
      {qh.enabled && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <ClockInput
            label="Starts"
            value={formatMinuteAsClock(qh.startMinute)}
            onChange={(v) =>
              update({
                notification: { quietHours: { startMinute: parseClockToMinute(v) } },
              })
            }
          />
          <ClockInput
            label="Ends"
            value={formatMinuteAsClock(qh.endMinute)}
            onChange={(v) =>
              update({
                notification: { quietHours: { endMinute: parseClockToMinute(v) } },
              })
            }
          />
        </div>
      )}
    </section>
  );
}

function ClockInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
        {label}
      </span>
      <input
        type="time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-pill border border-border bg-surface-canvas px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-progress"
      />
    </label>
  );
}
