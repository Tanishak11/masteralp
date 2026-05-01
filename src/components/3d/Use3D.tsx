"use client";

import { type ReactNode } from "react";
import { useWebGL3D } from "@/hooks/use-webgl-detect";

/**
 * UX Wave 7 — Render-3D-or-2D boundary.
 *
 * Pass `<Use3D scene={<MountainScene/>} fallback={<JourneyTrail .../>}>`.
 * When the WebGL probe + reduced-motion check pass, renders `scene`;
 * otherwise renders `fallback`. The fallback path covers the W2 SVG
 * mountain and W3 2D skills canvas verbatim — no behavior change for
 * devices that opt out.
 *
 * On first paint (before the probe resolves), the fallback is
 * rendered to avoid hydration mismatch.
 */
export function Use3D({
  scene,
  fallback,
}: {
  scene: ReactNode;
  fallback: ReactNode;
}) {
  const decision = useWebGL3D();
  if (decision === null) return <>{fallback}</>;
  return <>{decision ? scene : fallback}</>;
}
