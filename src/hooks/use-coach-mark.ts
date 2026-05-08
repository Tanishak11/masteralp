"use client";

import { useMemo } from "react";
import { usePreferences } from "@/hooks/use-preferences";
import { COACH_MARKS } from "@/components/coach-marks/registry";

/**
 * UX Wave 6 — Per-mark imperative hook.
 *
 * Most coach marks are surfaced automatically by <CoachMarkProvider>
 * based on route + registry. This hook covers the explicit case: a
 * specific component wants to know whether its mark is still
 * un-dismissed, and lets it manually dismiss without triggering a
 * route-level lookup.
 *
 * Returns null when the mark id is not in the registry.
 */
export function useCoachMark(id: string) {
  const { preferences, update } = usePreferences();
  const mark = useMemo(() => COACH_MARKS.find((m) => m.id === id) ?? null, [id]);
  if (!mark) {
    return { mark: null, isDismissed: true, dismiss: () => {} };
  }
  const dismissed = preferences?.coachMarks.dismissed ?? [];
  const isDismissed = dismissed.includes(id);
  return {
    mark,
    isDismissed,
    dismiss: () => {
      if (dismissed.includes(id)) return;
      update({ coachMarks: { dismissed: [...dismissed, id] } });
    },
  };
}
