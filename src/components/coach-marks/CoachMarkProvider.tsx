"use client";

import { useEffect, useMemo, useState } from "react";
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

  // 2026-05 audit: derive the candidate from props instead of writing
  // it via setState inside an effect. The 480ms delay before SHOWING
  // (so the page paints + anchor selector resolves) is the only
  // legitimately effect-driven part — split that into its own state.
  const candidate = useMemo<CoachMarkDef | null>(() => {
    if (!preferences) return null;
    if (preferences.privacy.pauseAtlas) return null;
    const dismissed = preferences.coachMarks.dismissed ?? [];
    return findCoachMarkForRoute(pathname ?? "", dismissed) ?? null;
  }, [pathname, preferences]);

  const [active, setActive] = useState<CoachMarkDef | null>(null);

  useEffect(() => {
    if (!candidate) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActive(null);
      return;
    }
    // setActive is the time-delayed reveal — the React rule's
    // documented "external timer" exception. The candidate itself is
    // pure-derived above; only the show-after-paint timer is
    // effectful here.
    const t = setTimeout(() => setActive(candidate), 480);
    return () => clearTimeout(t);
  }, [candidate]);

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
