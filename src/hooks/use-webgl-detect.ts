"use client";

import { useEffect, useState } from "react";
import { detectWebGL, prefersReducedMotionOS } from "@/lib/3d/webgl-detect";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 7 — Hook returning whether 3D should render.
 *
 * Decision matrix:
 *   1. SSR / no-window → false (render 2D fallback)
 *   2. WebGL feature-detect fails → false
 *   3. OS or user-pref `reducedMotion` is on → false
 *   4. otherwise → true
 *
 * Returns null on first render to avoid hydration mismatch — consumers
 * should render the 2D fallback while null and swap once the hook
 * resolves.
 */
export function useWebGL3D(): boolean | null {
  const [decision, setDecision] = useState<boolean | null>(null);
  const { preferences } = usePreferences();

  useEffect(() => {
    const userReducedMotion = preferences?.reducedMotion ?? false;
    const supported = detectWebGL();
    const reduceMotion = userReducedMotion || prefersReducedMotionOS();
    setDecision(supported && !reduceMotion);
  }, [preferences?.reducedMotion]);

  return decision;
}
