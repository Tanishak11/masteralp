import { format } from "date-fns";
import { Flag } from "lucide-react";

import { cn } from "@/lib/utils";
import type { JourneyViewModel } from "@/lib/services/path-view-model";

const LETTER_TONE = {
  success: "text-emerald-200",
  warning: "text-amber-200",
  destructive: "text-rose-200",
} as const;

export function JourneySummit({
  summit,
}: {
  summit: JourneyViewModel["summit"];
}) {
  const dateLabel = summit.examDate ? format(summit.examDate, "MMM d") : null;
  return (
    <div className="flex flex-col items-end gap-1 text-right">
      <Flag
        className="h-7 w-7 fill-amber-400 text-amber-400 drop-shadow-[0_0_10px_rgba(252,191,73,0.6)]"
        strokeWidth={2}
      />
      <div className="text-[12px] font-medium text-white/85">
        {summit.examTitle}
        {dateLabel ? `, ${dateLabel}` : ""}
      </div>
      <div
        className={cn(
          "text-2xl font-semibold tabular-nums leading-none",
          LETTER_TONE[summit.projectedTone],
        )}
      >
        {summit.projectedLetter}
      </div>
      <div className="text-[10px] uppercase tracking-[0.22em] text-white/55">
        Projected
      </div>
    </div>
  );
}
