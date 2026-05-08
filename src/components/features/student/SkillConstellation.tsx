"use client";

import { useMemo, useRef, useState } from "react";

interface StarEvidence {
  conceptId: string;
  conceptName: string;
  courseCode: string | null;
  courseTitle: string | null;
  pKnown: number;
  weight: number;
}

interface Star {
  id: string;
  name: string;
  slug: string;
  pKnown: number;
  recencyDays: number;
  evidence: StarEvidence[];
}

interface Props {
  stars: Star[];
  /** Seed — usually the student userId. Keeps layout deterministic
   *  across visits so the constellation feels stable. */
  seed: string;
}

const VIEWBOX = 800;
const CENTER = VIEWBOX / 2;

// Golden-angle constant (in radians) — gives a non-clustered spiral
// that fills space evenly. ~137.508° in degrees.
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const STAR_RADIUS_MIN = 3;
const STAR_RADIUS_MAX = 14;
const SPIRAL_STEP = 22;

/**
 * Phase 15 — pure-SVG starfield constellation (user picked this over
 * xyflow). Each universal-concept becomes a star. Position via
 * golden-angle spiral seeded by studentId so the layout is stable
 * across visits. Pan via drag on background; zoom via wheel. Click a
 * star to open the side detail panel.
 *
 * Color encodes recency:
 *   < 7 days  → bright cyan       (#7dd3fc)
 *   < 30 days → warm white        (#fef3c7)
 *   < 90 days → faded amber       (#f59e0b)
 *   ≥ 90 days → dim grey          (#64748b)
 *
 * Size encodes mastery — `STAR_RADIUS_MIN + (MAX - MIN) * pKnown`.
 *
 * The SVG `filter` adds a Gaussian glow that scales with mastery, so
 * mastered concepts visually "shine" while weak ones are pinpricks.
 */
export function SkillConstellation({ stars, seed }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(
    () => stars.find((s) => s.id === selectedId) ?? null,
    [stars, selectedId],
  );

  // Deterministic offset per seed so two students don't see identical
  // initial layouts (avoids the "everyone's Big-O is in the same spot"
  // uncanny valley).
  const seedOffset = useMemo(() => seedToAngle(seed), [seed]);

  const positioned = useMemo(() => {
    return stars.map((star, i) => {
      const r = SPIRAL_STEP * Math.sqrt(i + 1);
      const theta = i * GOLDEN_ANGLE + seedOffset;
      const x = CENTER + r * Math.cos(theta);
      const y = CENTER + r * Math.sin(theta);
      const radius =
        STAR_RADIUS_MIN +
        (STAR_RADIUS_MAX - STAR_RADIUS_MIN) * Math.max(0, Math.min(1, star.pKnown));
      const color = recencyToColor(star.recencyDays);
      const glow = 1 + 6 * Math.max(0, Math.min(1, star.pKnown));
      return { star, x, y, radius, color, glow };
    });
  }, [stars, seedOffset]);

  // Pan + zoom state — tracked as a viewBox transform.
  const [view, setView] = useState({
    x: 0,
    y: 0,
    scale: 1,
  });
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  function onWheel(e: React.WheelEvent<SVGSVGElement>) {
    e.preventDefault();
    setView((prev) => {
      const next = prev.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1);
      return { ...prev, scale: Math.max(0.4, Math.min(4, next)) };
    });
  }
  function onPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (e.target instanceof SVGCircleElement) return; // let star clicks through
    dragRef.current = { x: e.clientX, y: e.clientY };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };
    setView((prev) => ({
      ...prev,
      x: prev.x - dx / prev.scale,
      y: prev.y - dy / prev.scale,
    }));
  }
  function onPointerUp() {
    dragRef.current = null;
  }

  // viewBox: pan offsets + scale around center.
  const vbWidth = VIEWBOX / view.scale;
  const vbHeight = VIEWBOX / view.scale;
  const vbX = (VIEWBOX - vbWidth) / 2 + view.x;
  const vbY = (VIEWBOX - vbHeight) / 2 + view.y;

  if (stars.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-gradient-to-b from-slate-950/80 to-indigo-950/40 p-12 text-center">
        <div className="mx-auto w-3 h-3 rounded-full bg-cyan-300/80 shadow-[0_0_16px_4px_rgba(125,211,252,0.6)] mb-4" />
        <p className="text-sm font-semibold text-foreground/90 mb-1">
          Your constellation will grow as you learn
        </p>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          Each concept you master becomes a new star. Cross-course
          mastery rolls up into this view nightly — keep going and watch
          it fill in.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
      <div className="rounded-xl border border-border bg-gradient-to-b from-slate-950 to-indigo-950 overflow-hidden">
        <svg
          viewBox={`${vbX} ${vbY} ${vbWidth} ${vbHeight}`}
          className="w-full aspect-square cursor-grab active:cursor-grabbing select-none touch-none"
          onWheel={onWheel}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          aria-label="Skill constellation"
        >
          <defs>
            {positioned.map(({ star, glow }) => (
              <filter
                key={`glow-${star.id}`}
                id={`glow-${star.id}`}
                x="-100%"
                y="-100%"
                width="300%"
                height="300%"
              >
                <feGaussianBlur stdDeviation={glow} result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            ))}
          </defs>

          {/* Faint background dust — purely decorative. */}
          <BackgroundDust seed={seed} />

          {positioned.map(({ star, x, y, radius, color }) => (
            <g key={star.id}>
              <circle
                cx={x}
                cy={y}
                r={radius}
                fill={color}
                filter={`url(#glow-${star.id})`}
                opacity={selectedId && selectedId !== star.id ? 0.45 : 1}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedId(star.id === selectedId ? null : star.id);
                }}
                style={{ cursor: "pointer" }}
                aria-label={`${star.name}, mastery ${(star.pKnown * 100).toFixed(0)}%`}
              />
              {radius > 6 ? (
                <text
                  x={x + radius + 4}
                  y={y + 3}
                  fontSize={9}
                  fill="#e2e8f0"
                  opacity={0.65}
                  pointerEvents="none"
                >
                  {star.name}
                </text>
              ) : null}
            </g>
          ))}
        </svg>
      </div>

      <aside className="rounded-xl border border-border bg-card p-4 min-h-[200px]">
        {selected ? (
          <div className="space-y-3">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                Universal concept
              </p>
              <h2 className="text-base font-semibold">{selected.name}</h2>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md border border-border/60 bg-background p-2">
                <p className="text-[10px] uppercase text-muted-foreground">
                  Mastery
                </p>
                <p className="text-base font-semibold tabular-nums">
                  {(selected.pKnown * 100).toFixed(0)}%
                </p>
              </div>
              <div className="rounded-md border border-border/60 bg-background p-2">
                <p className="text-[10px] uppercase text-muted-foreground">
                  Last touched
                </p>
                <p className="text-base font-semibold tabular-nums">
                  {selected.recencyDays}d ago
                </p>
              </div>
            </div>

            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1.5">
                Evidence ({selected.evidence.length})
              </p>
              <ul className="space-y-1.5">
                {selected.evidence.map((e) => (
                  <li
                    key={e.conceptId}
                    className="text-xs flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{e.conceptName}</p>
                      {e.courseCode ? (
                        <p className="text-[10px] text-muted-foreground truncate">
                          {e.courseCode} · {e.courseTitle}
                        </p>
                      ) : null}
                    </div>
                    <span className="tabular-nums text-muted-foreground shrink-0">
                      {(e.pKnown * 100).toFixed(0)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="text-xs text-muted-foreground">
            <p className="font-medium text-foreground mb-1">
              Click a star for details
            </p>
            <p>
              Each star is one universal concept you&rsquo;ve touched.
              Bigger = more mastered, brighter = more recent. Drag to
              pan, scroll to zoom.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────

function recencyToColor(days: number): string {
  if (days < 7) return "#7dd3fc";   // bright cyan
  if (days < 30) return "#fef3c7";  // warm white
  if (days < 90) return "#f59e0b";  // faded amber
  return "#64748b";                  // dim grey
}

/**
 * Hash the seed to a stable angular offset in [0, 2π). FNV-1a is fine
 * here — only needs to be deterministic, not cryptographic.
 */
function seedToAngle(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 0xffffffff) * Math.PI * 2;
}

/**
 * Decorative twinkle pattern. Tiny low-opacity dots seeded by the same
 * student id so it's stable. Doesn't represent data.
 */
function BackgroundDust({ seed }: { seed: string }) {
  const dust = useMemo(() => {
    // Seeded xorshift RNG, fully scoped inside this useMemo. The
    // immutability rule sees `h` mutated inside `next()`, but `h` is
    // a local closed over the memo body — it dies when the memo
    // returns.
    /* eslint-disable react-hooks/immutability */
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    function next() {
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      h ^= h >>> 16;
      return ((h >>> 0) / 0xffffffff);
    }
    /* eslint-enable react-hooks/immutability */
    return Array.from({ length: 80 }, () => ({
      x: next() * VIEWBOX,
      y: next() * VIEWBOX,
      r: 0.4 + next() * 0.6,
      o: 0.15 + next() * 0.35,
    }));
  }, [seed]);
  return (
    <g aria-hidden="true">
      {dust.map((d, i) => (
        <circle
          key={i}
          cx={d.x}
          cy={d.y}
          r={d.r}
          fill="#cbd5f5"
          opacity={d.o}
        />
      ))}
    </g>
  );
}
