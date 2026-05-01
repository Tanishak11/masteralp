"use client";

/**
 * UX Wave 7 — Haptics feature detect.
 *
 * `navigator.vibrate` is widely supported on Android Chrome but
 * silently no-op on iOS Safari (Apple has never enabled it for web
 * pages — only PWAs via WebKit beta). We treat that as "unsupported"
 * so consumers can skip scheduling work for silent devices.
 */

export function isHapticsSupported(): boolean {
  if (typeof navigator === "undefined") return false;
  return typeof navigator.vibrate === "function";
}
