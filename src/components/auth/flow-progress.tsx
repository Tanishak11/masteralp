import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = [
  { n: 1, label: "Account" },
  { n: 2, label: "Verify" },
  { n: 3, label: "Subscribe" },
] as const;

type FlowStep = 1 | 2 | 3;

export function FlowProgress({
  step,
  complete = false,
  className,
}: {
  /** The step the user is currently on (1–3). */
  step: FlowStep;
  /** If true, all prior steps AND the current step show as complete (used on /billing/success). */
  complete?: boolean;
  className?: string;
}) {
  return (
    <ol
      aria-label="Sign-up progress"
      className={cn("flex items-center gap-2 text-xs", className)}
    >
      {STEPS.map((s, i) => {
        const isDone = complete ? s.n <= step : s.n < step;
        const isActive = !complete && s.n === step;
        const isLast = i === STEPS.length - 1;

        return (
          <li key={s.n} className="flex items-center gap-2 flex-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold transition-colors",
                  isDone
                    ? "bg-primary text-primary-foreground"
                    : isActive
                      ? "bg-primary/10 text-primary ring-1 ring-primary"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {isDone ? <Check className="h-3 w-3" /> : s.n}
              </span>
              <span
                className={cn(
                  "truncate font-medium",
                  isActive
                    ? "text-foreground"
                    : isDone
                      ? "text-foreground/80"
                      : "text-muted-foreground",
                )}
              >
                {s.label}
              </span>
            </div>
            {!isLast && (
              <span
                aria-hidden
                className={cn(
                  "h-px flex-1 transition-colors",
                  isDone ? "bg-primary/60" : "bg-border",
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export type { FlowStep };
