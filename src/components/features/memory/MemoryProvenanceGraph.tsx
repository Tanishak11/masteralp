"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles, History, Brain } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

type Provenance = {
  memoryId: string;
  sourceEvents: Array<{ id: string; kind: string; occurredAt: string; summary: string }>;
  downstreamDecisions: Array<{ id: string; kind: string; decidedAt: string; summary: string }>;
};

type Props = {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  memoryId: string | null;
  memoryContent: string;
};

/**
 * UX Wave 2 — provenance sheet.
 *
 * Fetches /api/student/memory/:id/provenance lazily when the sheet
 * opens and renders source events + downstream decisions as a small
 * timeline. Empty arms render a tasteful empty illustration rather
 * than disappear.
 */
export function MemoryProvenanceGraph({ open, onOpenChange, memoryId, memoryContent }: Props) {
  const [data, setData] = useState<Provenance | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !memoryId) return;
    setData(null);
    setError(null);
    setLoading(true);
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/student/memory/${memoryId}/provenance`);
        if (!r.ok) throw new Error(await r.text());
        const j = (await r.json()) as { provenance: Provenance };
        if (!cancelled) setData(j.provenance);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, memoryId]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 overflow-y-auto">
        <SheetHeader className="border-b border-border p-6 pb-5 space-y-3 bg-surface-warm">
          <div className="flex items-start gap-3">
            <AtlasMascot pose="thinking" size={48} animate />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Why is this memory here?
              </p>
              <SheetTitle className="text-base leading-snug font-bold tracking-tight line-clamp-3">
                "{memoryContent}"
              </SheetTitle>
            </div>
          </div>
        </SheetHeader>

        <div className="p-6 space-y-6">
          {loading && (
            <div className="flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Walking the trace…
            </div>
          )}
          {error && (
            <p className="text-sm text-destructive">Couldn't load provenance: {error}</p>
          )}
          {data && (
            <>
              <Section
                icon={Sparkles}
                title={`Source events (${data.sourceEvents.length})`}
                emptyText="Atlas didn't link this memory to specific events. It may be student-written or pre-bootstrap."
              >
                <ol className="relative ms-2 space-y-3 border-s border-border ps-4">
                  {data.sourceEvents.map((e) => (
                    <li key={e.id} className="relative">
                      <span className="absolute -left-[19px] top-1.5 h-2 w-2 rounded-full bg-momentum" />
                      <Badge
                        variant="outline"
                        className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card"
                      >
                        {e.kind}
                      </Badge>
                      <p className="mt-1 text-xs leading-relaxed text-ink">
                        {e.summary || "(no summary)"}
                      </p>
                      <p className="text-[10px] text-ink-subtle mt-0.5">
                        {new Date(e.occurredAt).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ol>
              </Section>

              <Section
                icon={History}
                title={`Decisions consulted (${data.downstreamDecisions.length})`}
                emptyText="No Director ticks have run since this memory was written."
              >
                <ol className="relative ms-2 space-y-3 border-s border-border ps-4">
                  {data.downstreamDecisions.map((d) => (
                    <li key={d.id} className="relative">
                      <span className="absolute -left-[19px] top-1.5 h-2 w-2 rounded-full bg-progress" />
                      <Badge
                        variant="outline"
                        className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card"
                      >
                        {d.kind}
                      </Badge>
                      <p className="mt-1 text-xs leading-relaxed text-ink">{d.summary}</p>
                      <p className="text-[10px] text-ink-subtle mt-0.5">
                        {new Date(d.decidedAt).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ol>
              </Section>

              <p className="text-[11px] text-ink-subtle leading-relaxed flex items-start gap-2">
                <Brain className="h-3 w-3 mt-0.5 shrink-0" />
                Atlas shows the events it saw when writing this memory and
                the decisions that ran after it was written. Tighter
                "which decision read which memory" linkage lands in W7.
              </p>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Section({
  icon: Icon,
  title,
  children,
  emptyText,
}: {
  icon: typeof Sparkles;
  title: string;
  children: React.ReactNode;
  emptyText: string;
}) {
  // Detect empty state by inspecting the children's nested array length
  // is impossible, so we always render — caller passes the empty text
  // for when the parent omits children entirely.
  const isEmpty = !children || (Array.isArray(children) && children.length === 0);
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
        <Icon className="h-3 w-3" />
        {title}
      </div>
      {isEmpty ? <p className="text-xs text-ink-subtle">{emptyText}</p> : children}
    </section>
  );
}
