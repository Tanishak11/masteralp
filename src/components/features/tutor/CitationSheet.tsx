"use client";

import { useEffect, useState } from "react";
import { Loader2, BookOpen, ExternalLink } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import type { CitationLite } from "./CitationChip";

export type CitationDetail = {
  chunkId: string;
  text: string;
  materialTitle: string;
  sectionTitle: string | null;
  pageNumber: number | null;
  materialUrl: string | null;
};

type Props = {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  citation: CitationLite;
  initialDetail?: CitationDetail;
};

/**
 * UX Wave 2 — citation source-sheet.
 *
 * Renders the underlying chunk excerpt for a tutor citation. Lazily
 * fetches `/api/student/material-chunks/<chunkId>` on first open. When
 * the chunk has a `materialUrl` (e.g. PDF), surfaces an "Open material"
 * deep-link.
 */
export function CitationSheet({ open, onOpenChange, citation, initialDetail }: Props) {
  const [detail, setDetail] = useState<CitationDetail | null>(initialDetail ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || detail) return;
    setLoading(true);
    setError(null);
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/student/material-chunks/${citation.chunkId}`);
        if (!r.ok) throw new Error(await r.text());
        const j = (await r.json()) as { chunk: CitationDetail };
        if (!cancelled) setDetail(j.chunk);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, detail, citation.chunkId]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 overflow-y-auto">
        <SheetHeader className="border-b border-border p-6 pb-5 space-y-3 bg-surface-warm">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-thinking-soft text-thinking">
              <BookOpen className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Source
              </p>
              <SheetTitle className="text-base leading-snug font-bold tracking-tight">
                {citation.materialTitle}
              </SheetTitle>
              {citation.sectionTitle && (
                <p className="mt-0.5 text-xs text-ink-muted">{citation.sectionTitle}</p>
              )}
            </div>
            {citation.pageNumber !== null && (
              <Badge
                variant="outline"
                className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-thinking/40 text-thinking bg-thinking-soft"
              >
                p.{citation.pageNumber}
              </Badge>
            )}
          </div>
        </SheetHeader>

        <div className="p-6 space-y-4">
          {loading && (
            <div className="flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading the source…
            </div>
          )}
          {error && (
            <p className="text-sm text-destructive">
              Couldn't load the chunk: {error}
            </p>
          )}
          {detail && (
            <>
              <blockquote className="rounded-card border border-border bg-card p-5 text-sm leading-relaxed text-ink whitespace-pre-wrap">
                {detail.text}
              </blockquote>
              {detail.materialUrl && (
                <a
                  href={detail.materialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-thinking hover:text-thinking/80"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open the full material
                </a>
              )}
            </>
          )}

          <p className="text-[11px] text-ink-subtle leading-relaxed pt-2">
            Atlas grounds tutor responses in your course materials. Every
            citation links back to the exact chunk it consulted — never a
            hallucinated paraphrase.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
