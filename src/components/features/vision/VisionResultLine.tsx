"use client";

import { useState } from "react";
import { CheckCircle2, AlertCircle, MinusCircle, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 3 — single line of vision-tutor output.
 *
 * Each line of the student's photographed work is rendered as a small
 * card with a verdict glyph, the line text, and (when wrong) a click
 * affordance that opens a sheet drilling into the misconception.
 */

export type LineVerdict = "OK" | "WRONG" | "PARTIAL" | "SKIP";

export type VisionLine = {
  index: number;
  text: string;
  verdict: LineVerdict;
  /** Short note from the vision tutor (e.g. "you applied the wrong rule here"). */
  note?: string | null;
  /** Optional concept the line maps to. */
  conceptId?: string | null;
  conceptName?: string | null;
  /** When the misconception is known, a 1-line tutor explanation of the fix. */
  fix?: string | null;
};

const VERDICT_META: Record<
  LineVerdict,
  { icon: typeof CheckCircle2; tint: string; label: string }
> = {
  OK:      { icon: CheckCircle2, tint: "text-progress-deep bg-progress-soft border-progress/30",       label: "OK" },
  WRONG:   { icon: AlertCircle,  tint: "text-destructive    bg-destructive/10 border-destructive/30",  label: "Wrong" },
  PARTIAL: { icon: AlertCircle,  tint: "text-momentum-deep  bg-momentum-soft border-momentum/30",      label: "Partial" },
  SKIP:    { icon: MinusCircle,  tint: "text-ink-muted      bg-muted          border-border",          label: "Skipped" },
};

export function VisionResultLine({ line }: { line: VisionLine }) {
  const [open, setOpen] = useState(false);
  const meta = VERDICT_META[line.verdict];
  const interactive = line.verdict !== "OK" && line.verdict !== "SKIP";
  return (
    <>
      <div
        className={cn(
          "group relative flex items-start gap-3 rounded-tile border bg-card p-3 transition-shadow ease-snap",
          interactive ? "hover:shadow-depth-1 cursor-pointer" : "",
          meta.tint.replace(/text-\S+/, "").replace(/bg-\S+/, "bg-card"),
          "border-border",
        )}
        onClick={interactive ? () => setOpen(true) : undefined}
        role={interactive ? "button" : undefined}
        tabIndex={interactive ? 0 : undefined}
      >
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-pill border text-[12px] font-mono font-bold",
            meta.tint,
          )}
        >
          L{line.index}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap text-[10px] font-bold uppercase tracking-widest text-ink-muted">
            <Badge
              variant="outline"
              className={cn(
                "rounded-pill text-[10px] font-bold uppercase tracking-widest border-transparent",
                meta.tint,
              )}
            >
              <meta.icon className="h-3 w-3 mr-1" strokeWidth={2.4} />
              {meta.label}
            </Badge>
            {line.conceptName && (
              <span className="text-ink-subtle font-mono normal-case">{line.conceptName}</span>
            )}
          </div>
          <p className="mt-1 text-sm font-mono text-ink leading-relaxed break-words">
            {line.text}
          </p>
          {line.note && (
            <p className={cn("mt-1 text-[12px] leading-snug", meta.tint.match(/text-\S+/)?.[0] ?? "text-ink-muted")}>
              {line.note}
            </p>
          )}
        </div>
        {interactive && (
          <ArrowRight className="h-3.5 w-3.5 text-ink-subtle shrink-0 self-center group-hover:translate-x-0.5 transition-transform" />
        )}
      </div>
      {interactive && (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="right" className="w-full sm:max-w-md p-0 overflow-y-auto">
            <SheetHeader className="border-b border-border p-6 pb-5 space-y-3 bg-surface-warm">
              <div className="flex items-start gap-3">
                <AtlasMascot pose="thinking" size={48} animate />
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                    Line {line.index} · {meta.label}
                  </p>
                  <SheetTitle className="text-base leading-snug font-bold tracking-tight font-mono break-words">
                    {line.text}
                  </SheetTitle>
                </div>
              </div>
            </SheetHeader>
            <div className="p-6 space-y-4">
              {line.note && (
                <div className="rounded-card border border-border bg-card p-4 shadow-depth-1">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted mb-1">
                    What Atlas saw
                  </p>
                  <p className="text-sm leading-relaxed text-ink">{line.note}</p>
                </div>
              )}
              {line.fix && (
                <div className="rounded-card border border-progress/30 bg-progress-soft p-4">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-progress-deep mb-1">
                    The fix
                  </p>
                  <p className="text-sm leading-relaxed text-progress-deep">{line.fix}</p>
                </div>
              )}
              {line.conceptName && (
                <p className="text-[11px] text-ink-subtle">
                  Concept · <span className="font-mono">{line.conceptName}</span>
                </p>
              )}
            </div>
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
