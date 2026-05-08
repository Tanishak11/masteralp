"use client";

import { cn } from "@/lib/utils";
import type { AnalysisSection as AnalysisSectionData } from "@/lib/types/path";
import { MarkdownLite } from "./MarkdownLite";

/**
 * Single section inside the Analysis Card.
 *
 * Magazine-grade layout per plan §4: small-caps section label, hairline
 * rule above, generous lead, no boxes. Whitespace separates sections —
 * the card is *one* surface, not five accordions.
 *
 * Phase 10e.4: `textMarkdown` is now rendered through `MarkdownLite`,
 * which handles **bold**, *italic*, `inline code`, and KaTeX
 * (`$inline$` and `$$display$$`). Council agents may use these in any
 * section text; the renderer escapes everything else.
 */
export function AnalysisSection({
  label,
  data,
  topRule,
  className,
  children,
}: {
  /** Small-caps label, e.g., "Why it works", "Tip", "Refer back to". */
  label: string;
  /** Section payload from the assembler. When null, the section
   *  renders nothing (the card just collapses past it). */
  data: AnalysisSectionData | null;
  /** Show the hairline rule at the top of the section. Defaults to true. */
  topRule?: boolean;
  className?: string;
  /** Optional render-after-text slot — used by ReferBackTo for the
   *  citation chip row, ConnectsTo for concept chips, etc. */
  children?: React.ReactNode;
}) {
  if (!data && !children) return null;

  return (
    <section
      className={cn(
        "py-4",
        topRule !== false && "border-t border-border/60",
        className,
      )}
      data-section-label={label.toLowerCase()}
    >
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        {label}
      </p>
      {data?.textMarkdown && <MarkdownLite markdown={data.textMarkdown} />}
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}
