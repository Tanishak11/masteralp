import { format } from "date-fns";
import { CalendarClock } from "lucide-react";

import type { CoachDeadline } from "@/lib/services/path-view-model";

import { CoachCardShell } from "./CoachCardShell";

interface Props {
  deadline: CoachDeadline;
}

/**
 * Soonest exam, midterm, project, or assignment-due date. The countdown helps
 * the student feel that the agent is tracking their calendar — not just
 * mastery scores.
 */
export function UpcomingDeadlineCard({ deadline }: Props) {
  const days = deadline.daysAway;
  const tone =
    days <= 3 ? "warning" : days <= 7 ? "primary" : "info";
  const label = days === 0 ? "Today" : days === 1 ? "Tomorrow" : `${days} days`;

  return (
    <CoachCardShell
      eyebrow="Upcoming deadline"
      icon={<CalendarClock className="h-3 w-3" />}
      tone={tone}
    >
      <h4 className="text-sm font-semibold leading-tight text-foreground">
        {deadline.title}
      </h4>
      <div className="mt-1 flex items-center gap-2 text-[11px]">
        <span className="rounded-full bg-foreground/8 px-1.5 py-0.5 font-medium tabular-nums text-foreground/80 ring-1 ring-foreground/15">
          {label}
        </span>
        <span className="text-muted-foreground">
          {format(deadline.date, "MMM d")}
        </span>
      </div>
    </CoachCardShell>
  );
}
