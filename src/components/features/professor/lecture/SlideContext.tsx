import { Layers, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 4 — slide-context tile for the Lecture Live podium.
 *
 * Renders the topic Atlas detected from the live transcript + the
 * time-on-slide. Designed to be glance-able from the podium so the
 * professor can clock context without leaving the room's eyeline.
 */

type Props = {
  topicName: string | null;
  topicId?: string | null;
  /** Seconds the current topic has been active. */
  timeOnSlideSec?: number;
  className?: string;
};

export function SlideContext({ topicName, timeOnSlideSec, className }: Props) {
  const minutes = timeOnSlideSec ? Math.floor(timeOnSlideSec / 60) : 0;
  const seconds = timeOnSlideSec ? timeOnSlideSec % 60 : 0;
  return (
    <article
      className={cn(
        "rounded-card border border-border bg-card p-5 shadow-depth-1",
        className,
      )}
    >
      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
        <Layers className="h-3 w-3 text-thinking" />
        Current topic
      </p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-ink-strong leading-tight">
        {topicName ?? "Listening for the lecture topic…"}
      </p>
      {timeOnSlideSec !== undefined && (
        <p className="mt-3 text-[12px] text-ink-muted font-mono inline-flex items-center gap-1.5">
          <Clock className="h-3 w-3" />
          {minutes}:{String(seconds).padStart(2, "0")} on this topic
        </p>
      )}
    </article>
  );
}
