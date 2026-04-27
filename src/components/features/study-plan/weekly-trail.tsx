"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight, Clock, CheckCircle2, Circle } from "lucide-react";
import { cn } from "@/lib/utils";

interface TrailMission {
  id: string;
  title: string;
  whyShown: string;
  estimatedMinutes: number | null;
  status: string;
  type: string;
  urgency: "critical" | "important" | "recommended";
}

interface Props {
  missions: TrailMission[];
  totalCount: number;
  completedCount: number;
  onMissionClick: (id: string) => void;
}

const URGENCY_DOT: Record<TrailMission["urgency"], string> = {
  critical: "bg-destructive",
  important: "bg-warning",
  recommended: "bg-primary/50",
};

export function WeeklyTrail({
  missions,
  totalCount,
  completedCount,
  onMissionClick,
}: Props) {
  if (missions.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-baseline justify-between">
          <CardTitle className="font-semibold">This week&rsquo;s path</CardTitle>
          <span className="text-xs text-muted-foreground tabular-nums">
            {completedCount} of {totalCount} done
          </span>
        </div>
      </CardHeader>
      <CardContent>
        <ol className="space-y-1">
          {missions.map((m, idx) => {
            const isComplete = m.status === "COMPLETED";
            const StatusIcon = isComplete ? CheckCircle2 : Circle;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onMissionClick(m.id)}
                  className="group w-full text-left rounded-lg -mx-2 px-2 py-3 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40"
                >
                  <div className="flex items-start gap-4">
                    {/* number + status indicator */}
                    <div className="flex flex-col items-center gap-1 pt-0.5 shrink-0">
                      <div className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[11px] font-semibold tabular-nums text-muted-foreground">
                        {idx + 1}
                      </div>
                      {idx < missions.length - 1 && (
                        <div className="h-6 w-px bg-border" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full shrink-0",
                            URGENCY_DOT[m.urgency],
                          )}
                          aria-hidden
                        />
                        <h4
                          className={cn(
                            "text-sm font-medium leading-snug truncate",
                            isComplete && "text-muted-foreground line-through",
                          )}
                        >
                          {m.title}
                        </h4>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 mb-2">
                        {m.whyShown}
                      </p>
                      <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                        {m.estimatedMinutes && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {m.estimatedMinutes} min
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity text-primary">
                          Open
                          <ArrowRight className="h-3 w-3" />
                        </span>
                      </div>
                    </div>

                    <StatusIcon
                      className={cn(
                        "h-4 w-4 shrink-0 mt-0.5",
                        isComplete ? "text-success" : "text-muted-foreground/40",
                      )}
                    />
                  </div>
                </button>
              </li>
            );
          })}
        </ol>

        {totalCount > missions.length && (
          <div className="mt-4 pt-4 border-t border-border">
            <Button
              variant="ghost"
              size="sm"
              asChild
              className="w-full justify-between text-muted-foreground"
            >
              <a href="/student/mastery-path/today">
                See all {totalCount} missions
                <ArrowRight className="h-4 w-4" />
              </a>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
