"use client";

import { useEffect } from "react";
import { usePreferences } from "@/hooks/use-preferences";
import { DYSLEXIA_CLASS } from "@/lib/fonts/dyslexia";

const REDUCED_MOTION_CLASS = "user-reduced-motion";
const SCREEN_READER_CLASS = "user-screen-reader";
const FONT_SIZE_PREFIX = "user-font-";

/**
 * UX Wave 6 — Mounts the user's preference flags onto `<html>` as
 * classes so global CSS rules can react. Class names are stable so
 * design-system docs can reference them.
 *
 * Mounted in the authenticated layouts (student + professor); unauth
 * routes don't have prefs to apply.
 */
export function PreferencesBodyClasses() {
  const { preferences } = usePreferences();
  useEffect(() => {
    if (typeof document === "undefined" || !preferences) return;
    const html = document.documentElement;
    html.classList.toggle(DYSLEXIA_CLASS, preferences.dyslexiaFont);
    html.classList.toggle(REDUCED_MOTION_CLASS, preferences.reducedMotion);
    html.classList.toggle(SCREEN_READER_CLASS, preferences.screenReaderMode);
    // Font-size scale: replace any prior `user-font-*` class.
    html.classList.forEach((cls) => {
      if (cls.startsWith(FONT_SIZE_PREFIX)) html.classList.remove(cls);
    });
    html.classList.add(`${FONT_SIZE_PREFIX}${preferences.fontSizeScale}`);
    // Theme: high-contrast mirrors data-theme attribute. We don't touch
    // light/dark — that's still owned by next-themes (mounted in
    // providers.tsx).
    if (preferences.theme === "high-contrast") {
      html.setAttribute("data-theme", "hc");
    } else if (html.getAttribute("data-theme") === "hc") {
      html.removeAttribute("data-theme");
    }
    // Accent palette: drives data-accent on <html>. globals.css has a
    // selector block per palette overriding the momentum trio. The
    // server-rendered HTML has no data-accent so the platform reads
    // as "calm" (the default) until this effect runs post-hydration.
    html.setAttribute("data-accent", preferences.accentPalette ?? "calm");
  }, [preferences]);
  return null;
}
