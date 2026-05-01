"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePreferences } from "@/hooks/use-preferences";
import type { Preferences } from "@/lib/services/preferences-shared";

/**
 * UX Wave 6 — Per-feature retention controls.
 *
 * Lets the student pick how long Atlas keeps each kind of data.
 * Values stored in User.preferences; cron-side enforcement is a
 * follow-up wave (W6 ships the surface + the contract).
 */

const RETENTION_OPTIONS = [
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
  { value: 180, label: "180 days" },
  { value: 365, label: "1 year" },
  { value: 1095, label: "3 years" },
];

const KEYS: Array<{
  key: keyof Preferences["privacy"]["retentionDays"];
  title: string;
  desc: string;
}> = [
  {
    key: "sessions",
    title: "Session history",
    desc: "Practice sessions, answers, time-on-task.",
  },
  {
    key: "photos",
    title: "Photographed work",
    desc: "Photos you snap of handwritten or printed work.",
  },
  {
    key: "voiceTranscripts",
    title: "Voice transcripts",
    desc: "Text of anything you said to the tutor.",
  },
  {
    key: "agentMemory",
    title: "Atlas's memory of you",
    desc: "Persisted notes Atlas writes about how you learn.",
  },
];

export function RetentionControls() {
  const { preferences, update } = usePreferences();
  const retention = preferences?.privacy.retentionDays;

  return (
    <section className="rounded-pebble border border-border bg-surface-elevated p-5">
      <h3 className="text-base font-bold text-ink-strong">Retention</h3>
      <p className="mt-1 text-sm text-ink-muted">
        Atlas keeps each kind of data for this many days. After that it&apos;s
        deleted on the next nightly sweep.
      </p>
      <div className="mt-4 space-y-3">
        {KEYS.map(({ key, title, desc }) => (
          <div
            key={key}
            className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-4 py-3 gap-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-strong">{title}</p>
              <p className="text-xs text-ink-muted mt-0.5">{desc}</p>
            </div>
            <Select
              value={String(retention?.[key] ?? 365)}
              onValueChange={(v) =>
                update({
                  privacy: { retentionDays: { [key]: Number(v) } },
                })
              }
            >
              <SelectTrigger className="w-[140px] rounded-pill">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RETENTION_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={String(o.value)}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </section>
  );
}
