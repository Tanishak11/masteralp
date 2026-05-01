"use client";

import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { MountainTerrain } from "./MountainTerrain";
import { MountainLandmark, type LandmarkState } from "./MountainLandmark";
import { MountainMascot } from "./MountainMascot";
import { MountainCamera } from "./MountainCamera";
import { MountainSky } from "./MountainSky";
import { useDayNightPalette } from "./DayNightCycle";
import { usePreferences } from "@/hooks/use-preferences";

/**
 * UX Wave 7 — 3D Mountain scene.
 *
 * Top-level R3F Canvas hosting terrain + sky + per-concept landmarks +
 * mascot at the active node + parallax camera. Receives the same
 * landmark anchors (x ∈ [0,1], y ∈ [0,1]) the W2 SVG mountain used,
 * mapped to world coordinates so the trail still ramps left→right
 * + bottom→top.
 *
 * Active landmark gets the lantern + mascot. Mastered landmarks fly
 * the gold flag. Unlearned nodes are chests.
 *
 * Falls back to W2 SVG mountain via <Use3D> when WebGL is unavailable.
 */

export interface MountainLandmarkVM {
  id: string;
  /** 0..1 horizontal position along the trail. */
  x: number;
  /** 0..1 trail vertical (1=base, 0=summit). */
  y: number;
  state: LandmarkState;
  label?: string;
  onClick?: () => void;
}

export function MountainScene({
  landmarks,
  todayIndex,
  height = 480,
  /** When true, the canvas ignores pointer events so a DOM overlay
   * above it receives clicks. Used by the path page where existing
   * 2D node DOM keeps the interaction model. */
  decorative = false,
}: {
  landmarks: MountainLandmarkVM[];
  todayIndex: number | null;
  height?: number;
  decorative?: boolean;
}) {
  const palette = useDayNightPalette();
  const { preferences } = usePreferences();
  const reducedMotion = preferences?.reducedMotion ?? false;

  const worlds = useMemo(() => {
    return landmarks.map((l) => {
      // Map normalized to world: x ∈ [0,1] → [-10,10], y ∈ [0,1] → [-7,5] (deeper at base)
      const wx = -10 + l.x * 20;
      const wz = -2 + (1 - l.y) * 5; // base further from camera, summit closer
      // Approximate terrain elevation (matches MountainTerrain ramp rough pattern)
      const xt = (wx + 12) / 24;
      const wy = Math.pow(Math.max(0, Math.min(1, xt)), 1.6) * 6 + 0.2;
      return { ...l, position: [wx, wy, wz] as [number, number, number] };
    });
  }, [landmarks]);

  const todayPos = todayIndex != null ? worlds[todayIndex]?.position : null;

  return (
    <div
      className="relative w-full overflow-hidden rounded-pebble"
      style={{ height, pointerEvents: decorative ? "none" : "auto" }}
      data-coach-mark="today-mountain"
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: "default" }}
        camera={{ position: [0, 6, 14], fov: 45, near: 0.1, far: 200 }}
      >
        <color attach="background" args={[palette.horizon]} />
        <MountainSky zenith={palette.zenith} horizon={palette.horizon} />
        <ambientLight intensity={palette.ambientIntensity} />
        <directionalLight
          position={palette.sunDirection}
          intensity={1.2}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <MountainTerrain />
        {worlds.map((w) => (
          <MountainLandmark
            key={w.id}
            position={w.position}
            state={w.state}
            label={w.label}
            onClick={w.onClick}
          />
        ))}
        {todayPos && (
          <MountainMascot
            position={[todayPos[0], todayPos[1] + 0.4, todayPos[2]]}
          />
        )}
        <MountainCamera reducedMotion={reducedMotion} />
        <fog attach="fog" args={[palette.horizon, 18, 60]} />
      </Canvas>
    </div>
  );
}
