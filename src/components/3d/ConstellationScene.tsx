"use client";

import { useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ConstellationStar } from "./ConstellationStar";
import { ConstellationOrbitControls } from "./ConstellationOrbitControls";
import { placeStarInCluster, recencyHue } from "./DomainCluster";
import type { Star } from "@/components/features/skills/ConstellationCanvas";
import type { StarPayload } from "@/components/features/skills/StarDetailSheet";
import { StarDetailSheet } from "@/components/features/skills/StarDetailSheet";

/**
 * UX Wave 7 — 3D Skills constellation scene.
 *
 * Replaces the W3 2D HTML-canvas constellation with a true 3D R3F
 * starfield. Stars cluster by domain; size = pKnown; hue = recency.
 * Click any star → opens the existing StarDetailSheet (reused from W3).
 *
 * OrbitControls let the user pan/zoom/spin. Subtle auto-rotate on idle
 * gives the field life. Reduced-motion users get autoRotate off (the
 * `<Use3D>` boundary already gates 3D off entirely for that case, so
 * here we can assume motion is allowed).
 */
export function ConstellationScene({ stars }: { stars: Star[] }) {
  const [selected, setSelected] = useState<Star | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const placed = useMemo(() => {
    return stars.map((s) => {
      const position = placeStarInCluster(s.id, s.domain ?? "general");
      const size = 0.18 + (s.pKnown ?? 0.5) * 0.6;
      const { color, emissive } = recencyHue(s.recencyDays);
      return { star: s, position, size, color, emissive };
    });
  }, [stars]);

  const payload: StarPayload | null = selected
    ? {
        id: selected.id,
        name: selected.name,
        pKnown: selected.pKnown,
        recencyDays: selected.recencyDays,
        domain: selected.domain ?? null,
        evidence: selected.evidence,
      }
    : null;

  return (
    <div className="relative h-[640px] w-full overflow-hidden rounded-pebble">
      <Canvas
        gl={{ antialias: true, powerPreference: "default" }}
        camera={{ position: [0, 4, 28], fov: 55, near: 0.1, far: 200 }}
        onPointerMissed={() => setHoveredId(null)}
      >
        <color attach="background" args={["#0c1230"]} />
        <ambientLight intensity={0.35} />
        <pointLight position={[0, 12, 12]} intensity={1.0} color="#fff5d6" />
        <fog attach="fog" args={["#0c1230", 30, 80]} />
        {placed.map((p) => (
          <ConstellationStar
            key={p.star.id}
            id={p.star.id}
            name={p.star.name}
            position={p.position}
            size={p.size}
            color={p.color}
            emissive={p.emissive}
            selected={selected?.id === p.star.id}
            hovered={hoveredId === p.star.id}
            onSelect={() => setSelected(p.star)}
          />
        ))}
        <ConstellationOrbitControls />
      </Canvas>
      <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-ink-subtle">
        {stars.length} stars · drag to spin · scroll to zoom
      </p>
      {payload && (
        <StarDetailSheet
          star={payload}
          open={!!selected}
          onOpenChange={(open) => !open && setSelected(null)}
        />
      )}
    </div>
  );
}
