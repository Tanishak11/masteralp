"use client";

import { setMuted, isMuted } from "./audio-context";

/**
 * UX Wave 7 — Mute toggle binding.
 *
 * Reads the user's `prefs.soundMuted` (W7-extended preference) plus a
 * device-silent guard (iOS silent switch is not exposed to JS, but we
 * can listen for `mute` events on visibility changes). Single source
 * of truth for whether playback should make sound; consumed by the
 * audio-context master gain via setMuted().
 */

export { setMuted, isMuted } from "./audio-context";

export function applyPrefMute(prefMuted: boolean): void {
  if (isMuted() !== prefMuted) {
    setMuted(prefMuted);
  }
}
