"use client";

import { useEffect } from "react";

/**
 * TimeOfDayAccent — sets a `data-tod` attribute on the document root
 * based on the user's local hour, so CSS variables can subtly shift
 * the accent across the day (plan §6 adaptive surface).
 *
 * Buckets (local hour):
 *   - 5–11   → "morning"   — slightly brighter, cooler
 *   - 12–17  → "afternoon" — balanced (default)
 *   - 18–22  → "evening"   — warmer
 *   - 23, 0–4 → "night"    — dimmer, softer
 *
 * The actual color shift lives in `globals.css` under the
 * `[data-tod="…"]` selector, so this component is a 1-line behavior
 * shim — no DOM, no render output.
 *
 * Re-runs on `visibilitychange` so a tab left open through sunset
 * picks up the evening accent next time it's foregrounded.
 */
export function TimeOfDayAccent() {
  useEffect(() => {
    function apply() {
      const h = new Date().getHours();
      const tod =
        h >= 5 && h <= 11
          ? "morning"
          : h >= 12 && h <= 17
            ? "afternoon"
            : h >= 18 && h <= 22
              ? "evening"
              : "night";
      document.documentElement.setAttribute("data-tod", tod);
    }
    apply();
    document.addEventListener("visibilitychange", apply);
    return () => document.removeEventListener("visibilitychange", apply);
  }, []);
  return null;
}
