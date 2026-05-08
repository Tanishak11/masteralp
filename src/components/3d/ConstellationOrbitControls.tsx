"use client";

import { OrbitControls } from "@react-three/drei";

/**
 * UX Wave 7 — Drei-wrapped orbit controls.
 *
 * Thin re-export with W7-friendly defaults: gentle damping, max
 * polar angle so the user can't roll the camera under the stars,
 * and a min/max distance that keeps the scene framed without
 * ever flying off into infinity.
 */
export function ConstellationOrbitControls() {
  return (
    <OrbitControls
      enableDamping
      dampingFactor={0.08}
      minDistance={6}
      maxDistance={48}
      minPolarAngle={Math.PI * 0.18}
      maxPolarAngle={Math.PI * 0.82}
      enablePan={false}
      autoRotate
      autoRotateSpeed={0.18}
    />
  );
}
