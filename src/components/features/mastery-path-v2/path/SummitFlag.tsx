"use client";

interface Props {
  x: number;
  y: number;
  score: number;
  label: string;
}

export function SummitFlag({ x, y, score, label }: Props) {
  const flagColor =
    score >= 75 ? "rgb(16,185,129)" : score >= 55 ? "rgb(245,158,11)" : "rgb(244,63,94)";

  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y + 50} stroke="rgb(71,85,105)" strokeWidth={1.5} />
      <polygon
        points={`${x},${y} ${x + 60},${y + 8} ${x},${y + 16}`}
        fill={flagColor}
        stroke={flagColor}
        strokeWidth={1}
      />
      <text x={x + 6} y={y + 13} fontSize={11} fontWeight={700} fill="white">
        {Math.round(score)} · {label}
      </text>
    </g>
  );
}
