"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { StarDetailSheet, type StarPayload } from "./StarDetailSheet";

/**
 * UX Wave 3 — 2D constellation canvas (3D upgrade lands in W7).
 *
 * Renders a starfield via the HTML <canvas> element. Each star's:
 *   - radius      ∝ pKnown
 *   - hue         ∝ recencyDays (recent = warm, stale = cool)
 *   - alpha       ∝ pKnown (faint = lower mastery)
 *
 * Stars cluster spatially by domain via a deterministic hash of the
 * star id, with a soft jitter from a per-render seed so the layout
 * feels alive without bouncing on rerender.
 *
 * Pan + zoom: mouse drag pans, mousewheel + pinch zoom. Touch pan via
 * single-touch drag; pinch zoom is a stretch (W7 deliverable). Click /
 * tap selects a star and opens StarDetailSheet.
 */

export type Star = {
  id: string;
  name: string;
  pKnown: number;
  recencyDays: number;
  domain?: string | null;
  evidence: StarPayload["evidence"];
};

type Props = {
  stars: Star[];
  /** Stable seed for the spatial layout (e.g. user.id). */
  seed: string;
  className?: string;
};

const W = 1280;
const H = 700;
const MAX_RADIUS = 22;
const MIN_RADIUS = 3;

export function ConstellationCanvas({ stars, seed, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<Star | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const dragRef = useRef<{ startX: number; startY: number; vx: number; vy: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Compute deterministic positions per star.
  const placed = useMemo(() => {
    return stars.map((s) => {
      const h = hash(`${seed}::${s.id}`);
      const cluster = clusterFor(s.domain ?? "general");
      const angle = (h % 360) * (Math.PI / 180);
      const radius = 60 + (h % 320);
      const cx = cluster.x + Math.cos(angle) * radius;
      const cy = cluster.y + Math.sin(angle) * radius;
      return { star: s, cx, cy };
    });
  }, [stars, seed]);

  // Render the canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    // Soft warm background
    const grad = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 1.4);
    grad.addColorStop(0, "rgba(255, 200, 120, 0.05)");
    grad.addColorStop(1, "rgba(50, 30, 12, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.k, view.k);

    // Edges (faint domain link lines among same-cluster stars)
    ctx.strokeStyle = "rgba(255, 200, 120, 0.10)";
    ctx.lineWidth = 0.6;
    const byCluster = new Map<string, Array<{ cx: number; cy: number }>>();
    for (const p of placed) {
      const k = p.star.domain ?? "general";
      const arr = byCluster.get(k) ?? [];
      arr.push({ cx: p.cx, cy: p.cy });
      byCluster.set(k, arr);
    }
    for (const arr of byCluster.values()) {
      for (let i = 0; i < arr.length - 1; i++) {
        ctx.beginPath();
        ctx.moveTo(arr[i].cx, arr[i].cy);
        ctx.lineTo(arr[i + 1].cx, arr[i + 1].cy);
        ctx.stroke();
      }
    }

    // Stars
    for (const p of placed) {
      const r = MIN_RADIUS + p.star.pKnown * (MAX_RADIUS - MIN_RADIUS);
      const recencyT = Math.max(0, Math.min(1, 1 - Math.min(p.star.recencyDays, 30) / 30));
      const hue = 35 + recencyT * 80; // warm orange -> warm green
      const alpha = 0.45 + p.star.pKnown * 0.55;
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, r, 0, Math.PI * 2);
      ctx.fillStyle = `oklch(0.78 0.20 ${hue} / ${alpha})`;
      ctx.shadowColor = `oklch(0.78 0.20 ${hue} / ${alpha * 0.6})`;
      ctx.shadowBlur = r * 1.6;
      ctx.fill();
      ctx.shadowBlur = 0;
      // Halo for hovered star
      if (p.star.id === hoveredId) {
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, r + 6, 0, Math.PI * 2);
        ctx.strokeStyle = "oklch(0.78 0.18 65 / 0.9)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [placed, view, hoveredId]);

  // Hit-testing on click
  function handleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const rect = canvasRef.current!.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (W / rect.width);
    const py = (e.clientY - rect.top) * (H / rect.height);
    const wx = (px - view.x) / view.k;
    const wy = (py - view.y) / view.k;
    let best: { star: Star; dist: number } | null = null;
    for (const p of placed) {
      const r = MIN_RADIUS + p.star.pKnown * (MAX_RADIUS - MIN_RADIUS);
      const dist = Math.hypot(p.cx - wx, p.cy - wy);
      if (dist <= r + 6 && (best === null || dist < best.dist)) {
        best = { star: p.star, dist };
      }
    }
    if (best) setSelected(best.star);
  }

  // Hover hit-testing for halo
  function handleMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const rect = canvasRef.current!.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (W / rect.width);
    const py = (e.clientY - rect.top) * (H / rect.height);
    const wx = (px - view.x) / view.k;
    const wy = (py - view.y) / view.k;
    let nearestId: string | null = null;
    let nearestDist = Infinity;
    for (const p of placed) {
      const r = MIN_RADIUS + p.star.pKnown * (MAX_RADIUS - MIN_RADIUS);
      const dist = Math.hypot(p.cx - wx, p.cy - wy);
      if (dist <= r + 8 && dist < nearestDist) {
        nearestId = p.star.id;
        nearestDist = dist;
      }
    }
    setHoveredId(nearestId);
  }

  // Drag-to-pan
  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    canvasRef.current?.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, vx: view.x, vy: view.y };
  }
  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    handleMove(e);
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setView((v) => ({ ...v, x: dragRef.current!.vx + dx, y: dragRef.current!.vy + dy }));
  }
  function onPointerUp() {
    dragRef.current = null;
  }
  function onWheel(e: React.WheelEvent<HTMLCanvasElement>) {
    e.preventDefault();
    const direction = e.deltaY > 0 ? 0.9 : 1.1;
    setView((v) => ({ ...v, k: Math.max(0.5, Math.min(3, v.k * direction)) }));
  }

  return (
    <>
      <div
        ref={wrapRef}
        className={cn(
          "relative w-full overflow-hidden rounded-pebble border border-border bg-surface-night",
          "shadow-depth-2",
          className,
        )}
        style={{ aspectRatio: `${W} / ${H}` }}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClick={handleClick}
          onWheel={onWheel}
          aria-label="Skill constellation — click a star to inspect"
          role="img"
        />
        <p className="pointer-events-none absolute bottom-3 left-3 rounded-pill bg-surface-overlay px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
          {stars.length} stars · drag to pan · scroll to zoom
        </p>
      </div>
      <StarDetailSheet
        open={selected !== null}
        onOpenChange={(v) => !v && setSelected(null)}
        star={
          selected
            ? {
                id: selected.id,
                name: selected.name,
                pKnown: selected.pKnown,
                recencyDays: selected.recencyDays,
                domain: selected.domain ?? null,
                evidence: selected.evidence,
              }
            : null
        }
      />
    </>
  );
}

/** FNV-1a hash for deterministic per-id positions. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Cluster center per domain (5 fixed positions across the canvas). */
function clusterFor(domain: string): { x: number; y: number } {
  const slots = [
    { x: 280, y: 220 },
    { x: 760, y: 180 },
    { x: 1020, y: 380 },
    { x: 540, y: 480 },
    { x: 220, y: 500 },
  ];
  const i = hash(domain) % slots.length;
  return slots[i];
}
