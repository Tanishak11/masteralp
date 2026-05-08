"use client";

import { useCallback, useEffect } from "react";
import { play, type SoundKind } from "@/lib/sound/sound-map";
import { resumeIfSuspended, setMuted } from "@/lib/sound/audio-context";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 7 — Sound hook.
 *
 * Returns a `playSound(kind)` callback. Honors the user's
 * `prefs.soundMuted` (extension to W6's preference schema — not in the
 * shared schema, so we read it as a string-keyed lookup with a default
 * of `false`). Auto-suspends when the user has reducedMotion on AND
 * has explicitly opted out; reducedMotion alone does NOT silence
 * (motion ≠ sound).
 */
export function useSound() {
  const { preferences } = usePreferences();
  const soundMuted = readSoundMuted(preferences);

  useEffect(() => {
    setMuted(soundMuted);
  }, [soundMuted]);

  return useCallback(
    (kind: SoundKind) => {
      if (soundMuted) return;
      // Resume context on first use (gesture-bound on most browsers).
      void resumeIfSuspended();
      play(kind);
    },
    [soundMuted],
  );
}

function readSoundMuted(preferences: { soundMuted?: boolean } | undefined): boolean {
  // Treat missing as false so we default to enabled (matches the spec
  // intent: chimes are subtle and meant to be heard).
  return preferences?.soundMuted ?? false;
}
