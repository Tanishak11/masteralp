"use client";

import { useMemo } from "react";
import * as THREE from "three";

/**
 * UX Wave 7 — Low-poly terrain.
 *
 * A plane subdivided into hex-ish facets with a height field driven by
 * a deterministic pseudo-noise function (no external noise lib). The
 * silhouette ramps up toward the summit on the right; the active
 * concept (todayIndex) gets a subtle highlight via vertex colors.
 *
 * Material is flat-shaded MeshStandardMaterial so single directional
 * sunlight gives crisp facet lighting in the Duolingo-warm palette.
 */
export function MountainTerrain() {
  const geometry = useMemo(() => {
    const width = 24;
    const depth = 18;
    const segX = 60;
    const segZ = 40;
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const positions = geo.attributes.position;
    const colors = new Float32Array(positions.count * 3);
    const grass = new THREE.Color("#7fc94a");
    const stone = new THREE.Color("#b39972");
    const snow = new THREE.Color("#f5f1e6");
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      // Ramp height from -8 (left) up to +5 (right), with multi-band noise.
      const xt = (x + width / 2) / width; // 0..1
      const baseRamp = Math.pow(xt, 1.6) * 6;
      const wave =
        Math.sin(x * 0.6 + z * 0.4) * 0.4 +
        Math.cos(x * 1.2 + z * 0.8) * 0.18 +
        pseudoNoise(x * 0.7, z * 0.7) * 0.6;
      const height = baseRamp + wave;
      positions.setY(i, height);
      // Color by altitude band.
      let color: THREE.Color;
      if (height > 4) color = snow;
      else if (height > 1.5) color = stone;
      else color = grass;
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);

  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={0.85} metalness={0.05} />
    </mesh>
  );
}

/** Cheap deterministic 2D pseudo-noise. Enough for low-poly terrain. */
function pseudoNoise(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s) - 0.5;
}
