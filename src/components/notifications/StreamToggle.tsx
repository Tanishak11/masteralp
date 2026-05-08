"use client";

import { Switch } from "@/components/ui/switch";
import { Sparkles, Settings, Users } from "lucide-react";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 6 — Per-stream toggles.
 *
 * Three streams: Nudges (Atlas-generated), System (account-level),
 * Social (peer + intervention). Each can be toggled independently;
 * the channel toggle is a separate axis.
 */
export function StreamToggle() {
  const { preferences, update } = usePreferences();
  if (!preferences) return null;
  const s = preferences.notification.streams;

  const rows = [
    {
      key: "nudges" as const,
      label: "Nudges",
      desc: "Atlas-generated reminders — review-due, deadline pressure, streak save.",
      icon: Sparkles,
    },
    {
      key: "system" as const,
      label: "System",
      desc: "Account changes, security, billing.",
      icon: Settings,
    },
    {
      key: "social" as const,
      label: "Social",
      desc: "Professor messages, peer chat, mentions.",
      icon: Users,
    },
  ];

  return (
    <section className="rounded-pebble border border-border bg-surface-elevated p-5">
      <h3 className="text-base font-bold text-ink-strong">Streams</h3>
      <p className="text-sm text-ink-muted mt-0.5">
        What Atlas should ping you about. Independent from the channel
        you receive it on.
      </p>
      <div className="mt-4 space-y-3">
        {rows.map(({ key, label, desc, icon: Icon }) => (
          <div
            key={key}
            className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-4 py-3"
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <span className="flex h-9 w-9 items-center justify-center rounded-tile bg-momentum-soft text-momentum-deep shrink-0">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink-strong">{label}</p>
                <p className="text-xs text-ink-muted mt-0.5">{desc}</p>
              </div>
            </div>
            <Switch
              checked={s[key]}
              onCheckedChange={(checked: boolean) =>
                update({ notification: { streams: { [key]: checked } } })
              }
              aria-label={label}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
