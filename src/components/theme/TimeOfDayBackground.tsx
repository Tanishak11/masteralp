"use client";

import { useEffect } from "react";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 7 — Time-of-day adaptive theming.
 *
 * Recomputes the `--surface-warm` token every 30 minutes based on the
 * user's local time. Five bands per the W7 spec:
 *   05–10  cool dawn (slight blue cast)
 *   10–14  bright cream (default)
 *   14–18  warm afternoon (slight peach)
 *   18–22  sunset (deeper warm)
 *   22–05  night (deep warm-tinted dark, even in light mode)
 *
 * Toggleable via Settings → Theme (User.preferences.timeOfDayTheme).
 * When off, removes the override so the W1 default token applies.
 */

const BANDS = [
  { startHour: 5, endHour: 10, light: "oklch(0.96 0.022 245)", dark: "oklch(0.22 0.025 245)" }, // cool dawn
  { startHour: 10, endHour: 14, light: "oklch(0.965 0.030 70)", dark: "oklch(0.24 0.030 60)" }, // bright cream (W1 default)
  { startHour: 14, endHour: 18, light: "oklch(0.955 0.045 50)", dark: "oklch(0.26 0.040 45)" }, // warm afternoon
  { startHour: 18, endHour: 22, light: "oklch(0.93 0.06 35)", dark: "oklch(0.22 0.055 35)" }, // sunset
  { startHour: 22, endHour: 24, light: "oklch(0.18 0.030 40)", dark: "oklch(0.14 0.025 40)" }, // night (deep)
  { startHour: 0, endHour: 5, light: "oklch(0.18 0.030 40)", dark: "oklch(0.14 0.025 40)" }, // night (early)
];

function bandForHour(hour: number) {
  return BANDS.find((b) => hour >= b.startHour && hour < b.endHour) ?? BANDS[1]!;
}

export function TimeOfDayBackground() {
  const { preferences } = usePreferences();
  const enabled = preferences?.timeOfDayTheme ?? false;

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (!enabled) {
      root.style.removeProperty("--surface-warm");
      return;
    }
    function apply() {
      const hour = new Date().getHours();
      const band = bandForHour(hour);
      // Pick light/dark by what the user is currently viewing.
      const isDark =
        root.classList.contains("dark") ||
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      root.style.setProperty("--surface-warm", isDark ? band.dark : band.light);
    }
    apply();
    // Tick every 30 minutes; the 30-min cadence avoids whiplash and
    // matches the band granularity above.
    const interval = window.setInterval(apply, 30 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [enabled]);

  return null;
}
