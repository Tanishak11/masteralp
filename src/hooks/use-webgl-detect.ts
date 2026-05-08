"use client";

import { useSyncExternalStore } from "react";
import { detectWebGL, prefersReducedMotionOS } from "@/lib/3d/webgl-detect";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 7 — Hook returning whether 3D should render.
 *
 * Decision matrix:
 *   1. SSR / no-window → null (render 2D fallback during hydration)
 *   2. WebGL feature-detect fails → false
 *   3. OS or user-pref `reducedMotion` is on → false
 *   4. otherwise → true
 *
 * Returns null on first render to avoid hydration mismatch — consumers
 * should render the 2D fallback while null and swap once the hook
 * resolves.
 *
 * Implementation: derived directly via useSyncExternalStore so we don't
 * trip React 19's `react-hooks/set-state-in-effect` lint, which flagged
 * the prior useEffect+setState pattern as cascading-render-prone.
 */
const subscribeToReducedMotion = (cb: () => void) => {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export function useWebGL3D(): boolean | null {
  const { preferences } = usePreferences();
  const userReducedMotion = preferences?.reducedMotion ?? false;

  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => {
      const supported = detectWebGL();
      const reduceMotion = userReducedMotion || prefersReducedMotionOS();
      return supported && !reduceMotion;
    },
    // Server snapshot — null forces consumers to render the 2D fallback
    // until the client hydrates and the real decision is available.
    () => null,
  );
}
