import { cn } from "@/lib/utils";
import { AlertTriangle, HelpCircle, CheckCircle2 } from "lucide-react";

interface MasteryCardProps {
  name: string;
  score: number;
  level: string;
  hasMisconceptions: boolean;
  isUnstable: boolean;
  className?: string;
}

const LEVEL_LABELS: Record<string, string> = {
  NOT_STARTED: "Not started",
  MISCONCEPTION: "Misconception",
  BEGINNING: "Beginning",
  DEVELOPING: "Developing",
  PROFICIENT: "Proficient",
  MASTERED: "Mastered",
};

const LEVEL_COLORS: Record<string, string> = {
  NOT_STARTED: "text-muted-foreground",
  MISCONCEPTION: "text-destructive",
  BEGINNING: "text-amber-600 dark:text-amber-400",
  DEVELOPING: "text-yellow-600 dark:text-yellow-400",
  PROFICIENT: "text-blue-600 dark:text-blue-400",
  MASTERED: "text-success",
};

const BAR_COLORS: Record<string, string> = {
  NOT_STARTED: "bg-muted",
  MISCONCEPTION: "bg-destructive",
  BEGINNING: "bg-amber-500",
  DEVELOPING: "bg-yellow-500",
  PROFICIENT: "bg-blue-500",
  MASTERED: "bg-success",
};

export function MasteryCard({
  name,
  score,
  level,
  hasMisconceptions,
  isUnstable,
  className,
}: MasteryCardProps) {
  const clampedScore = Math.max(0, Math.min(100, score));

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium text-sm truncate">{name}</span>
          {hasMisconceptions && (
            <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" />
          )}
          {isUnstable && !hasMisconceptions && (
            <HelpCircle className="h-3.5 w-3.5 text-warning shrink-0" />
          )}
          {level === "MASTERED" && (
            <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={cn("text-xs font-medium", LEVEL_COLORS[level] ?? "text-muted-foreground")}>
            {LEVEL_LABELS[level] ?? level}
          </span>
          <span className="text-xs tabular-nums text-muted-foreground font-medium">
            {score}%
          </span>
        </div>
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
        <div
          className={cn("h-full rounded-full transition-all duration-500", BAR_COLORS[level] ?? "bg-muted-foreground")}
          style={{ width: `${clampedScore}%` }}
        />
      </div>
    </div>
  );
}
