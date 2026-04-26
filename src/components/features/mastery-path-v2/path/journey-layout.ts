export type Anchor = { x: number; y: number };

export type JourneyAnchors = {
  trail: Anchor[];
  summit: Anchor;
  trailWithSummit: Anchor[];
};

const PAD_LEFT = 0.05;
const PAD_RIGHT = 0.18;
const BASELINE_START = 0.78;
const BASELINE_END = 0.32;
const WAVE_AMP = 0.04;
const SUMMIT: Anchor = { x: 0.96, y: 0.14 };

export function computeAnchors(count: number): JourneyAnchors {
  if (count === 0) {
    return { trail: [], summit: SUMMIT, trailWithSummit: [SUMMIT] };
  }

  const trail: Anchor[] = [];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const x = PAD_LEFT + t * (1 - PAD_LEFT - PAD_RIGHT);
    const eased = 1 - Math.pow(1 - t, 1.5);
    const baseY = BASELINE_START + eased * (BASELINE_END - BASELINE_START);
    const wave = WAVE_AMP * Math.sin(t * Math.PI * 2);
    trail.push({ x, y: baseY - wave * 0.6 });
  }

  return {
    trail,
    summit: SUMMIT,
    trailWithSummit: [...trail, SUMMIT],
  };
}

export function buildSvgPath(
  anchors: Anchor[],
  width: number,
  height: number,
): string {
  if (anchors.length === 0) return "";
  const points = anchors.map((a) => ({ x: a.x * width, y: a.y * height }));
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? points[i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}
