"use client";

import { useCallback } from "react";
import { trigger, type HapticKind } from "@/lib/haptics/patterns";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 7 — Haptic hook.
 *
 * Returns a `triggerHaptic(kind)` callback. Honors the user's
 * `prefs.hapticsEnabled` (default true) and the OS-level reduce
 * motion preference (the browser layer ignores vibrate when iOS
 * Reduce Motion is on).
 */
export function useHaptic() {
  const { preferences } = usePreferences();
  const enabled = preferences?.hapticsEnabled ?? true;

  return useCallback(
    (kind: HapticKind) => {
      if (!enabled) return;
      trigger(kind);
    },
    [enabled],
  );
}
