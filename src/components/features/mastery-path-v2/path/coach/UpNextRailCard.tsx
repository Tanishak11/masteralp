import { ListOrdered } from "lucide-react";

import type { JourneyViewModel } from "@/lib/services/path-view-model";

import { CoachCardShell } from "./CoachCardShell";

interface Props {
  items: JourneyViewModel["upNext"];
}

/**
 * Rail-sized version of the existing UpNextCard. The original lives over the
 * journey scene (visible on warm renders); this one slots into the rail so the
 * scene can host the activity overlay during cold-start.
 */
export function UpNextRailCard({ items }: Props) {
  return (
    <CoachCardShell
      eyebrow="Up next"
      icon={<ListOrdered className="h-3 w-3" />}
      tone="neutral"
    >
      {items.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">
          Nothing scheduled yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={`${item.rank}-${item.name}`}
              className="flex items-center gap-2 text-[12px]"
            >
              <span className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-foreground/10 text-[10px] font-semibold text-foreground/80">
                {item.rank}
              </span>
              <span className="truncate font-medium text-foreground/90">
                {item.name}
              </span>
              <span className="ml-auto whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
                {item.estimatedMinutes} min · {item.dayLabel}
              </span>
            </li>
          ))}
        </ul>
      )}
    </CoachCardShell>
  );
}
