"use client";

interface Props {
  node: {
    id: string;
    name: string;
    mastery: number;
    isToday: boolean;
    isMastered: boolean;
    x: number;
    y: number;
  };
}

export function MountainNode({ node }: Props) {
  const r = node.isToday ? 18 : 14;
  const fill = node.isMastered
    ? "rgb(16,185,129)" // emerald
    : node.isToday
      ? "rgb(99,102,241)" // indigo
      : "rgb(226,232,240)"; // slate-200
  const stroke = node.isToday ? "rgb(67,56,202)" : "rgb(148,163,184)";
  const textY = node.y + r + 14;

  return (
    <g>
      {node.isToday && (
        <circle cx={node.x} cy={node.y} r={r + 6} fill="rgb(99,102,241)" opacity={0.18} />
      )}
      <circle cx={node.x} cy={node.y} r={r} fill={fill} stroke={stroke} strokeWidth={2} />
      <text
        x={node.x}
        y={node.y + 4}
        textAnchor="middle"
        fontSize={11}
        fontWeight={600}
        fill={node.isMastered || node.isToday ? "white" : "rgb(71,85,105)"}
      >
        {Math.round(node.mastery)}
      </text>
      <text
        x={node.x}
        y={textY}
        textAnchor="middle"
        fontSize={11}
        fill="hsl(var(--muted-foreground))"
        style={{ pointerEvents: "none" }}
      >
        {truncate(node.name, 18)}
      </text>
    </g>
  );
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}
