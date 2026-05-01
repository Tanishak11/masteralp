"use client";

import { useTheme } from "next-themes";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Sun, Moon, Contrast, MonitorSmartphone } from "lucide-react";
import { usePreferences } from "@/hooks/use-preferences";
import { cn } from "@/lib/utils";

/**
 * UX Wave 6 — Theme section.
 *
 * Light / Dark / High contrast / System + the W7 time-of-day switch
 * (UI-only this wave; activated when W7 ships its theme provider).
 *
 * Light/dark are owned by next-themes; high-contrast layers via the
 * `data-theme="hc"` attribute set by PreferencesBodyClasses.
 */
export default function ThemeSettings() {
  const { setTheme: setNextTheme, theme: nextTheme } = useTheme();
  const { preferences, update } = usePreferences();

  const current = preferences?.theme ?? (nextTheme as "light" | "dark" | "system" | "high-contrast" | undefined) ?? "system";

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
          <CardTitle className="font-medium">Time-of-day theming</CardTitle>
          <CardDescription>
            A subtle warmth shift through the day. Cool at dawn, deeper at
            sunset. Activates with Wave 7.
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
