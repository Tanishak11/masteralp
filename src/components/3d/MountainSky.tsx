"use client";

import { useMemo } from "react";
import * as THREE from "three";

/**
 * UX Wave 7 — Sky dome.
 *
 * Inverted sphere mesh with a vertical gradient mapped via vertex colors.
 * Two color stops (zenith + horizon) chosen from the time-of-day band
 * so the sky drifts cool-dawn → warm-afternoon → sunset → night
 * over the course of a day.
 */
export function MountainSky({
  zenith,
  horizon,
}: {
  zenith: string;
  horizon: string;
}) {
  const geometry = useMemo(() => {
    const sphere = new THREE.SphereGeometry(50, 32, 24);
    const positions = sphere.attributes.position;
    const colors = new Float32Array(positions.count * 3);
    const top = new THREE.Color(zenith);
    const bot = new THREE.Color(horizon);
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      const t = THREE.MathUtils.clamp((y + 50) / 100, 0, 1);
      const c = bot.clone().lerp(top, t);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    sphere.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return sphere;
  }, [zenith, horizon]);

  return (
    <mesh geometry={geometry} scale={[-1, 1, 1]}>
      <meshBasicMaterial vertexColors side={THREE.BackSide} />
    </mesh>
  );
}
