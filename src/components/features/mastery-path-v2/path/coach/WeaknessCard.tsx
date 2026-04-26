import { TriangleAlert } from "lucide-react";

import type { CoachWeakness } from "@/lib/services/path-view-model";

import { CoachCardShell } from "./CoachCardShell";

interface Props {
  weakness: CoachWeakness;
}

/**
 * Highlights the lowest-mastery concept on the planner's recommended path.
 * Renders nothing when every recommended concept is already at 80%+.
 */
export function WeaknessCard({ weakness }: Props) {
  return (
    <CoachCardShell
      eyebrow="Biggest weakness"
      icon={<TriangleAlert className="h-3 w-3" />}
      tone="warning"
    >
      <h4 className="text-sm font-semibold leading-tight text-foreground">
        {weakness.conceptName}
      </h4>
      <div className="mt-1 flex items-center gap-2 text-[11px]">
        <span className="rounded-full bg-rose-500/12 px-1.5 py-0.5 font-medium tabular-nums text-rose-300 ring-1 ring-rose-300/30">
          {Math.round(weakness.mastery)}%
        </span>
        <span className="text-muted-foreground">mastery</span>
      </div>
      <p className="mt-2 line-clamp-2 text-[12px] leading-snug text-muted-foreground">
        {weakness.reason}
      </p>
    </CoachCardShell>
  );
}
