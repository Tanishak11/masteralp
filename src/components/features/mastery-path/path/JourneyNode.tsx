import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { JourneyNodeVM } from "@/lib/services/path-view-model";

import { TopicCardPopover } from "./TopicCardPopover";

interface Props {
  node: JourneyNodeVM;
  courseId: string;
  position: { x: number; y: number };
  index: number;
  /// Opens the WhyThisSheet keyed to this node. Lifted into the page so the
  /// Sheet can render once at the top level rather than once per node.
  onExplainWhy: (node: JourneyNodeVM) => void;
}

const DOT = {
  mastered:
    "bg-emerald-400 shadow-[0_0_18px_4px_rgba(52,211,153,0.45)] ring-1 ring-emerald-200/30",
  today:
    "bg-amber-300 shadow-[0_0_28px_8px_rgba(252,191,73,0.7)] ring-2 ring-amber-200/60",
  upcoming:
    "bg-white/85 shadow-[0_0_8px_2px_rgba(255,255,255,0.18)] ring-1 ring-white/20",
  notStarted: "bg-white/35 ring-1 ring-white/15",
} as const;

const NAME = {
  mastered: "text-emerald-100/95",
  today: "text-amber-100",
  upcoming: "text-white/90",
  notStarted: "text-white/55",
} as const;

const META = {
  mastered: "text-emerald-200/80",
  today: "text-amber-200",
  upcoming: "text-white/65",
  notStarted: "text-white/40",
} as const;

export function JourneyNode({ node, courseId, position, index, onExplainWhy }: Props) {
  const isToday = node.state === "today";
  // Alternate label placement so adjacent trail labels don't collide on the
  // wider desktop scene. Today's node always keeps its label below so the
  // primary CTA stays in a predictable spot.
  const labelAbove = !isToday && index % 2 === 1;

  return (
    <div
      className="absolute"
      style={{
        left: `${position.x * 100}%`,
        top: `${position.y * 100}%`,
        transform: "translate(-50%, -50%)",
      }}
    >
      <div
        className={cn(
          "relative flex items-center",
          labelAbove ? "flex-col-reverse" : "flex-col",
        )}
      >
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={`${node.name}, ${Math.round(node.mastery)}% mastery${node.dayLabel ? ", " + node.dayLabel : ""}`}
                className="relative grid place-items-center rounded-full p-2 -m-2 outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-amber-300/60"
              />
            }
          >
            {isToday && (
              <span
                aria-hidden
                className="pointer-events-none absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{
                  background:
                    "radial-gradient(circle, rgba(252,191,73,0.55) 0%, rgba(252,191,73,0.18) 38%, rgba(252,191,73,0) 70%)",
                  animation: "journey-today-pulse 3.5s ease-in-out infinite",
                }}
              />
            )}
            <span
              className={cn(
                "relative block h-4 w-4 rounded-full",
                DOT[node.state],
                isToday && "h-6 w-6",
              )}
            />
          </PopoverTrigger>
          <TopicCardPopover node={node} courseId={courseId} onExplainWhy={() => onExplainWhy(node)} />
        </Popover>

        <div
          className={cn(
            "pointer-events-none flex flex-col items-center text-center",
            labelAbove ? "mb-3" : "mt-3",
          )}
        >
          <div
            className={cn(
              "max-w-[8.5rem] text-[12px] font-semibold leading-tight",
              isToday && "text-[14px]",
              NAME[node.state],
            )}
          >
            {node.name}
          </div>
          {node.state !== "notStarted" && (
            <div
              className={cn(
                "mt-1 text-[11px] tabular-nums",
                isToday && "text-[13px] font-semibold",
                META[node.state],
              )}
            >
              {Math.round(node.mastery)}%
            </div>
          )}
          {node.dayLabel && (
            <div
              className={cn(
                "mt-0.5 text-[10px] uppercase tracking-[0.18em]",
                META[node.state],
              )}
            >
              {node.dayLabel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
