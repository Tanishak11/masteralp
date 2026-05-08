"use client";

import { isHapticsSupported } from "./is-supported";

/**
 * UX Wave 7 — Haptic patterns.
 *
 * Maps semantic event kinds to `navigator.vibrate` patterns. Patterns
 * are arrays in `[on-ms, off-ms, on-ms, ...]` form.
 *
 * Calibrated for restraint — a tap is 10ms, a celebration tops out at
 * 500ms. iOS Reduce Motion is honored implicitly: when the user has
 * the OS-level setting on, the browser treats vibration as no-op on
 * supporting platforms.
 */

export type HapticKind =
  | "tap"
  | "correct"
  | "incorrect"
  | "level-up"
  | "pull-refresh"
  | "snap"
  | "long-press";

const PATTERNS: Record<HapticKind, number[]> = {
  // 10ms quick tap (button presses, mode switches)
  tap: [10],
  // Three short taps for affirmation
  correct: [30, 30, 30, 30, 30],
  // One firm 80ms thud — non-judgmental but distinct
  incorrect: [80],
  // 500ms warm rumble for level-up + summit
  "level-up": [500],
  // Two beats on pull-to-refresh release
  "pull-refresh": [40, 40, 40],
  // 25ms snap for drag-snap-into-place
  snap: [25],
  // 80ms confirmation for long-press context menus
  "long-press": [80],
};

export function trigger(kind: HapticKind): void {
  if (!isHapticsSupported()) return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    /* swallow — some browsers throw on background tabs */
  }
}

export function cancel(): void {
  if (!isHapticsSupported()) return;
  try {
    navigator.vibrate(0);
  } catch {
    /* swallow */
  }
}
