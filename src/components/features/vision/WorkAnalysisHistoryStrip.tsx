import Image from "next/image";
import { format } from "date-fns";
import { CheckCircle2, AlertCircle, Camera } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkAnalysisHistoryItem } from "@/lib/services/work-analysis/history";
import { EmptyState } from "@/components/layout/empty-state";

/**
 * UX Wave 3 — horizontal strip of past WorkAnalysis cards.
 *
 * Sits below the live submit area on the homework page. Each tile shows
 * the photo thumbnail, line counts, and a per-tile concept hint when
 * present. Empty state uses the Atlas mascot.
 */

export function WorkAnalysisHistoryStrip({ items }: { items: WorkAnalysisHistoryItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        mascot="climbing"
        title="No homework photos yet"
        description="Upload a photo of a problem you tried — Atlas will diagnose it line by line and your previous diagnoses will appear here."
        bordered
      />
    );
  }
  return (
    <section aria-labelledby="work-history-label">
      <p
        id="work-history-label"
        className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted mb-3"
      >
        Your photographed work · last {items.length}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((item) => {
          const flagged = item.errorLineCount > 0;
          return (
            <article
              key={item.id}
              className={cn(
                "rounded-card border border-border bg-card overflow-hidden shadow-depth-1",
                "transition-shadow ease-snap hover:shadow-depth-2",
              )}
            >
              <div className="relative h-32 w-full bg-muted">
                <Image
                  src={item.imageUrl}
                  alt={item.taskDescription ?? "Photographed work"}
                  fill
                  sizes="(max-width: 640px) 100vw, 25vw"
                  className="object-cover"
                />
                <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-pill bg-card/90 backdrop-blur px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                  <Camera className="h-2.5 w-2.5" />
                  {item.mode}
                </span>
              </div>
              <div className="p-3 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                  {format(new Date(item.createdAt), "MMM d · HH:mm")}
                </p>
                {item.taskDescription && (
                  <p className="text-sm font-medium text-ink-strong line-clamp-2 leading-snug">
                    {item.taskDescription}
                  </p>
                )}
                {item.conceptHintName && (
                  <p className="text-[11px] text-ink-subtle font-mono truncate">
                    {item.conceptHintName}
                  </p>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[11px] text-progress-deep font-mono">
                    <CheckCircle2 className="h-3 w-3" />
                    {item.lineCount - item.errorLineCount}
                  </span>
                  {flagged && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-destructive font-mono">
                      <AlertCircle className="h-3 w-3" />
                      {item.errorLineCount}
                    </span>
                  )}
                  <span className="ml-auto text-[10px] text-ink-subtle">
                    {item.lineCount} line{item.lineCount === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
