"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { CitationSheet, type CitationDetail } from "./CitationSheet";

/**
 * UX Wave 2 — citation pill rendered inline next to a tutor message.
 *
 * Click opens a sheet with the source chunk excerpt + page + section
 * so the student can audit Atlas's grounding without leaving the chat.
 */

export type CitationLite = {
  chunkId: string;
  materialTitle: string;
  sectionTitle: string | null;
  pageNumber: number | null;
};

type Props = {
  citation: CitationLite;
  /** Optional pre-loaded detail. When omitted, the sheet fetches by chunkId. */
  detail?: CitationDetail;
};

export function CitationChip({ citation, detail }: Props) {
  const [open, setOpen] = useState(false);
  const label =
    citation.sectionTitle ?? truncate(citation.materialTitle, 28);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-[11px] font-semibold",
          "bg-thinking-soft text-thinking border border-thinking/20",
          "hover:bg-thinking/15 transition-colors ease-snap",
        )}
        title={citation.materialTitle}
      >
        <BookOpen className="h-3 w-3" />
        <span className="max-w-[200px] truncate">{label}</span>
        {citation.pageNumber !== null && (
          <span className="font-mono text-thinking/80">p.{citation.pageNumber}</span>
        )}
      </button>
      <CitationSheet
        open={open}
        onOpenChange={setOpen}
        citation={citation}
        initialDetail={detail}
      />
    </>
  );
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
