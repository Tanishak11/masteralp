"use client";

import { Switch } from "@/components/ui/switch";
import { Mail, MessageSquare, Bell } from "lucide-react";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 6 — Per-channel toggles.
 *
 * Email / SMS / Push. SMS + Push render with "Coming soon" badges
 * because the dispatch services are UI stubs this wave.
 */
export function ChannelToggle() {
  const { preferences, update } = usePreferences();
  if (!preferences) return null;
  const ch = preferences.notification.channels;

  const items = [
    {
      key: "email" as const,
      label: "Email",
      desc: "Daily digest + nudges that need your attention.",
      icon: Mail,
      badge: undefined,
    },
    {
      key: "sms" as const,
      label: "SMS",
      desc: "Toggle now to opt in — wakes up when SMS launches.",
      icon: MessageSquare,
      badge: "Coming soon",
    },
    {
      key: "push" as const,
      label: "Push",
      desc: "Toggle now to opt in — wakes up when push launches.",
      icon: Bell,
      badge: "Coming soon",
    },
  ];

  return (
    <section className="rounded-pebble border border-border bg-surface-elevated p-5">
      <h3 className="text-base font-bold text-ink-strong">Channels</h3>
      <p className="text-sm text-ink-muted mt-0.5">
        Where Atlas reaches you. You can change these anytime.
      </p>
      <div className="mt-4 space-y-3">
        {items.map(({ key, label, desc, icon: Icon, badge }) => (
          <div
            key={key}
            className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-4 py-3"
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <span className="flex h-9 w-9 items-center justify-center rounded-tile bg-progress-soft text-progress-deep shrink-0">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink-strong flex items-center gap-2">
                  {label}
                  {badge && (
                    <span className="rounded-pill bg-thinking-soft text-thinking px-2 py-0.5 text-[10px] font-bold uppercase">
                      {badge}
                    </span>
                  )}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">{desc}</p>
              </div>
            </div>
            <Switch
              checked={ch[key]}
              onCheckedChange={(checked: boolean) =>
                update({ notification: { channels: { [key]: checked } } })
              }
              aria-label={label}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
