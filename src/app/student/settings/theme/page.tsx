"use client";

import { useTheme } from "next-themes";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Sun, Moon, Contrast, MonitorSmartphone } from "lucide-react";
import { usePreferences } from "@/hooks/use-preferences";
import { cn } from "@/lib/utils";

type AccentPalette = "calm" | "momentum" | "growth" | "focus";

const ACCENT_OPTIONS: { value: AccentPalette; label: string; preview: string }[] = [
  { value: "calm",     label: "Calm",     preview: "oklch(0.74 0.110 220)" },
  { value: "momentum", label: "Momentum", preview: "oklch(0.78 0.180 65)" },
  { value: "growth",   label: "Growth",   preview: "oklch(0.74 0.150 155)" },
  { value: "focus",    label: "Focus",    preview: "oklch(0.70 0.150 295)" },
];

/**
 * UX Wave 6 — Theme section.
 *
 * Light / Dark / High contrast / System + the W7 time-of-day switch
 * (UI-only this wave; activated when W7 ships its theme provider).
 *
 * Light/dark are owned by next-themes; high-contrast layers via the
 * `data-theme="hc"` attribute set by PreferencesBodyClasses.
 *
 * Accent picker chooses the platform's primary tone (the "go" color
 * used on Path hero CTAs, sidebar highlights, focus rings). Stored as
 * `accentPalette` on preferences and reflected as `data-accent` on
 * <html> so globals.css's per-palette overrides take effect.
 */
export default function ThemeSettings() {
  const { setTheme: setNextTheme, theme: nextTheme } = useTheme();
  const { preferences, update } = usePreferences();

  const current = preferences?.theme ?? (nextTheme as "light" | "dark" | "system" | "high-contrast" | undefined) ?? "system";
  const currentAccent: AccentPalette = preferences?.accentPalette ?? "calm";

  function pick(t: "light" | "dark" | "high-contrast" | "system") {
    update({ theme: t });
    if (t === "high-contrast") {
      // Keep next-themes pointed at the underlying tone (system); the
      // hc layer is applied via PreferencesBodyClasses.
      setNextTheme("system");
    } else {
      setNextTheme(t);
    }
  }

  function pickAccent(p: AccentPalette) {
    update({ accentPalette: p });
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Theme</CardTitle>
          <CardDescription>How Atlas looks. Inherits your system setting by default.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <ThemeTile
              label="Light"
              icon={<Sun className="h-5 w-5" />}
              active={current === "light"}
              onClick={() => pick("light")}
            />
            <ThemeTile
              label="Dark"
              icon={<Moon className="h-5 w-5" />}
              active={current === "dark"}
              onClick={() => pick("dark")}
            />
            <ThemeTile
              label="High contrast"
              icon={<Contrast className="h-5 w-5" />}
              active={current === "high-contrast"}
              onClick={() => pick("high-contrast")}
            />
            <ThemeTile
              label="Match system"
              icon={<MonitorSmartphone className="h-5 w-5" />}
              active={current === "system"}
              onClick={() => pick("system")}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Accent color</CardTitle>
          <CardDescription>
            The platform&apos;s primary tone — used on Path hero CTAs, sidebar
            highlights, and focus rings. Semantic colors (correct = green,
            info = blue) stay constant.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {ACCENT_OPTIONS.map((opt) => (
              <AccentTile
                key={opt.value}
                label={opt.label}
                preview={opt.preview}
                active={currentAccent === opt.value}
                onClick={() => pickAccent(opt.value)}
              />
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Time-of-day theming</CardTitle>
          <CardDescription>
            A subtle warmth shift through the day. Cool at dawn, deeper at
            sunset. Activates with Wave 7. Applies only to the Momentum
            accent palette.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <p className="text-sm text-ink-muted">Soft 30-minute step.</p>
          <Switch
            checked={preferences?.timeOfDayTheme ?? false}
            onCheckedChange={(checked: boolean) => update({ timeOfDayTheme: checked })}
            aria-label="Time-of-day theme"
          />
        </CardContent>
      </Card>
    </div>
  );
}

function AccentTile({
  label,
  preview,
  active,
  onClick,
}: {
  label: string;
  preview: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-pebble border bg-surface-elevated px-4 py-4 text-center transition-all",
        active
          ? "border-progress ring-2 ring-progress/30 shadow-depth-2"
          : "border-border hover:border-progress/40",
      )}
    >
      <span className="flex items-center justify-center">
        <span
          aria-hidden="true"
          className="block h-6 w-6 rounded-full border border-border/60"
          style={{ backgroundColor: preview }}
        />
      </span>
      <span className="mt-2 block text-xs font-semibold text-ink">{label}</span>
    </button>
  );
}

function ThemeTile({
  label,
  icon,
  active,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-pebble border bg-surface-elevated px-4 py-4 text-center transition-all",
        active
          ? "border-progress ring-2 ring-progress/30 shadow-depth-2"
          : "border-border hover:border-progress/40",
      )}
    >
      <span className="flex items-center justify-center text-ink-strong">{icon}</span>
      <span className="mt-2 block text-xs font-semibold text-ink">{label}</span>
    </button>
  );
}
