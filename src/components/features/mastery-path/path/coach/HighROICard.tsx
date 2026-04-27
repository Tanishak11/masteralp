import { TrendingUp } from "lucide-react";

import type { CoachHighROI } from "@/lib/services/path-view-model";

import { CoachCardShell } from "./CoachCardShell";

interface Props {
  highROI: CoachHighROI;
}

/**
 * The concept with the best gradeImpact / time ratio. Frames the agent's
 * recommendation as "your most efficient minute" — useful when the student is
 * short on time.
 */
export function HighROICard({ highROI }: Props) {
  const minutes = Math.max(1, highROI.timeToMasterMin);
  const ratio = (highROI.gradeImpactPct / minutes).toFixed(2);

  return (
    <CoachCardShell
      eyebrow="Highest ROI"
      icon={<TrendingUp className="h-3 w-3" />}
      tone="success"
    >
      <h4 className="text-sm font-semibold leading-tight text-foreground">
        {highROI.conceptName}
      </h4>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums">
        <span className="rounded-full bg-emerald-500/12 px-1.5 py-0.5 font-semibold text-emerald-300 ring-1 ring-emerald-300/30">
          +{highROI.gradeImpactPct.toFixed(1)}%
        </span>
        <span className="text-muted-foreground">AlpScore · {minutes} min</span>
      </div>
      <p className="mt-2 text-[12px] leading-snug text-muted-foreground">
        Best return on time right now ({ratio} pts per minute).
      </p>
    </CoachCardShell>
  );
}
