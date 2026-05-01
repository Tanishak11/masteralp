"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { usePreferences } from "@/hooks/use-preferences";
import { findCoachMarkForRoute, type CoachMarkDef } from "./registry";
import { CoachMark } from "./CoachMark";

/**
 * UX Wave 6 — Mounts the coach-mark system globally.
 *
 * On every route change, looks up the first registered mark whose
 * route matches and whose id is not in the user's dismissed list.
 * Two dismissal modes:
 *   - "Got it" — adds a short-lived id to the dismissed list (server
 *     persisted via prefs PATCH so it carries across devices).
 *   - "Don't show again" — adds the id to the dismissed list with
 *     intent to never resurface.
 *
 * Both modes share the same persistence path right now; if we want a
 * "snooze for one session" tier later, we'd track that locally.
 */
export function CoachMarkProvider() {
  const pathname = usePathname();
  const { preferences, update } = usePreferences();
  const [active, setActive] = useState<CoachMarkDef | null>(null);

  useEffect(() => {
    if (!preferences) {
      setActive(null);
      return;
    }
    if (preferences.privacy.pauseAtlas) {
      setActive(null);
      return;
    }
    const dismissed = preferences.coachMarks.dismissed ?? [];
    const candidate = findCoachMarkForRoute(pathname ?? "", dismissed);
    // Slight delay so the page paints + anchor selector resolves
    // before we measure for positioning.
    if (!candidate) {
      setActive(null);
      return;
    }
    const t = setTimeout(() => setActive(candidate), 480);
    return () => clearTimeout(t);
  }, [pathname, preferences]);

  if (!active) return null;

  function dismiss(id: string) {
    setActive(null);
    const current = preferences?.coachMarks.dismissed ?? [];
    if (current.includes(id)) return;
    update({ coachMarks: { dismissed: [...current, id] } });
  }

  return (
    <CoachMark
      mark={active}
      onDismiss={() => dismiss(active.id)}
      onDismissForever={() => dismiss(active.id)}
    />
  );
}
