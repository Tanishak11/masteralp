"use client";

/**
 * UX Wave 7 — WebGL detection.
 *
 * Probe-once helper. Creates a hidden canvas, asks for a WebGL2
 * context (falls back to WebGL1), and returns the result. Cached so
 * repeat calls don't allocate canvases.
 *
 * Used by `<Use3D>` boundary to decide between R3F scene + the W2
 * SVG mountain / W3 2D constellation fallback. Also factors in the
 * user's reduced-motion preference: if the system prefers reduced
 * motion, we skip 3D regardless of WebGL availability so we never
 * surprise users with parallax animations.
 */

let cached: boolean | null = null;

export function detectWebGL(): boolean {
  if (cached !== null) return cached;
  if (typeof window === "undefined" || typeof document === "undefined") {
    cached = false;
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const ctx =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    cached = !!ctx;
    return cached;
  } catch {
    cached = false;
    return false;
  }
}

export function prefersReducedMotionOS(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
