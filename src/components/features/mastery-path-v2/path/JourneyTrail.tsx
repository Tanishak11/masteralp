import { buildSvgPath, type Anchor } from "./journey-layout";

interface Props {
  anchors: Anchor[];
  todayAnchor: Anchor | null;
  width: number;
  height: number;
}

export function JourneyTrail({ anchors, todayAnchor, width, height }: Props) {
  const d = buildSvgPath(anchors, width, height);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="pointer-events-none absolute inset-0 h-full w-full"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="journey-trail-stroke" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(255,255,255,0.25)" />
          <stop offset="55%" stopColor="rgba(255,255,255,0.7)" />
          <stop offset="100%" stopColor="rgba(255,200,120,0.95)" />
        </linearGradient>
        <radialGradient id="journey-today-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(255,191,73,0.85)" />
          <stop offset="35%" stopColor="rgba(255,150,40,0.45)" />
          <stop offset="100%" stopColor="rgba(255,140,0,0)" />
        </radialGradient>
      </defs>

      {todayAnchor && (
        <ellipse
          cx={todayAnchor.x * width}
          cy={todayAnchor.y * height}
          rx={width * 0.22}
          ry={height * 0.55}
          fill="url(#journey-today-glow)"
        />
      )}

      <path
        d={d}
        fill="none"
        stroke="url(#journey-trail-stroke)"
        strokeWidth={4}
        strokeLinecap="round"
        style={{ filter: "drop-shadow(0 0 6px rgba(255,255,255,0.18))" }}
      />
    </svg>
  );
}
