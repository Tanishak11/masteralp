"use client";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 6 — Accessibility section.
 *
 * Five toggles + one scale:
 *   - dyslexiaFont (OpenDyslexic + spacing)
 *   - reducedMotion (inherits prefers-reduced-motion if off)
 *   - screenReaderMode (extra landmarks + verbose labels)
 *   - voiceNavFlag (W7 voice navigation feature flag)
 *   - fontSizeScale (small / default / large)
 *
 * All persist into User.preferences and are applied as `<html>`
 * classes by <PreferencesBodyClasses />.
 */
export default function AccessibilitySettings() {
  const { preferences, update } = usePreferences();
  if (!preferences) {
    return null;
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Accessibility</CardTitle>
          <CardDescription>
            Tweaks that make Atlas easier to use. They apply across every
            surface.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Row
            title="Dyslexia-friendly font"
            desc="Switch all text to OpenDyslexic, designed to reduce letter swapping."
            checked={preferences.dyslexiaFont}
            onChange={(v) => update({ dyslexiaFont: v })}
          />
          <Row
            title="Reduced motion"
            desc="Disable animations and parallax. Inherits your system setting by default."
            checked={preferences.reducedMotion}
            onChange={(v) => update({ reducedMotion: v })}
          />
          <Row
            title="Screen reader optimization"
            desc="Adds extra landmarks and verbose labels for assistive tech."
            checked={preferences.screenReaderMode}
            onChange={(v) => update({ screenReaderMode: v })}
          />
          <Row
            title="Voice navigation (beta)"
            desc="Talk to Atlas to move around. Currently behind a feature flag."
            checked={preferences.voiceNavFlag}
            onChange={(v) => update({ voiceNavFlag: v })}
            badge="Beta"
          />
          <Row
            title="Mute Atlas sounds"
            desc="Silences the celebration chimes, nudge windchime, and session bells."
            checked={preferences.soundMuted}
            onChange={(v) => update({ soundMuted: v })}
          />
          <Row
            title="Haptic feedback"
            desc="Subtle vibration on mobile for tabs, celebrations, pull-to-refresh."
            checked={preferences.hapticsEnabled}
            onChange={(v) => update({ hapticsEnabled: v })}
          />
          <div className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-4 py-3 gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-strong">Font size</p>
              <p className="text-xs text-ink-muted mt-0.5">
                Scales the entire interface.
              </p>
            </div>
            <Select
              value={preferences.fontSizeScale}
              onValueChange={(v) =>
                update({ fontSizeScale: v as "small" | "default" | "large" })
              }
            >
              <SelectTrigger className="w-[120px] rounded-pill">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="small">Small</SelectItem>
                <SelectItem value="default">Default</SelectItem>
                <SelectItem value="large">Large</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({
  title,
  desc,
  checked,
  onChange,
  badge,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  badge?: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-4 py-3 gap-3">
      <div className="min-w-0 pr-3">
        <p className="text-sm font-semibold text-ink-strong flex items-center gap-2">
          {title}
          {badge && (
            <span className="rounded-pill bg-thinking-soft text-thinking px-2 py-0.5 text-[10px] font-bold uppercase">
              {badge}
            </span>
          )}
        </p>
        <p className="text-xs text-ink-muted mt-0.5">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
