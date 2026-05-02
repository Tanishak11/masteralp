"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
import { CitationSheet } from "@/components/features/tutor/CitationSheet";
import type { CitationLite } from "@/components/features/tutor/CitationChip";
import { cn } from "@/lib/utils";
import type { CitationChip as CitationChipData } from "@/lib/types/path";

/**
 * MaterialReferenceButton — wraps a CitationChip into the Analysis
 * Card's "Refer back to" row format.
 *
 * Reuses the existing tutor CitationSheet (UX Wave 2) — every citation
 * surface in the platform now opens the same source-sheet, so the
 * student builds one mental model of "tap a chip → see the chunk".
 *
 * Plan §4.4 calls for paragraph-pulse highlight on open; that animation
 * lands in P10e once Framer Motion shared-layout is wired sitewide.
 */
export function MaterialReferenceButton({
  chip,
}: {
  chip: CitationChipData;
}) {
  const [open, setOpen] = useState(false);

  const citation: CitationLite = {
    chunkId: chip.chunkId,
    materialTitle: chip.materialTitle,
    sectionTitle: deriveSectionTitleFromLabel(chip.displayLabel, chip.materialTitle),
    pageNumber: chip.pageNumber ?? null,
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center gap-2 rounded-pill px-3 py-1.5",
          "border border-thinking/20 bg-thinking-soft text-thinking",
          "text-xs font-semibold",
          "transition-all duration-150 ease-snap hover:scale-[1.02]",
        )}
        title="Open the source chunk"
      >
        <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
        <span className="max-w-[280px] truncate">{chip.displayLabel}</span>
        {chip.pageNumber !== undefined && (
          <span className="font-mono text-thinking/80 text-[10px]">
            p.{chip.pageNumber}
          </span>
        )}
      </button>
      <CitationSheet
        open={open}
        onOpenChange={setOpen}
        citation={citation}
      />
    </>
  );
}

function deriveSectionTitleFromLabel(
  displayLabel: string,
  materialTitle: string,
): string | null {
  // The builder concatenates `${materialTitle} · ${sectionTitle}` for
  // the displayLabel. Recover the section piece if present.
  if (!displayLabel.startsWith(materialTitle)) return null;
  const tail = displayLabel.slice(materialTitle.length);
  const trimmed = tail.replace(/^\s*·\s*/, "").trim();
  return trimmed.length > 0 ? trimmed : null;
}
