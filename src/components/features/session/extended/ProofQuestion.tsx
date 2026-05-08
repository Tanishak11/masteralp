"use client";

import { useEffect, useRef, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

/**
 * Phase 18 — PROOF input. Markdown + LaTeX (`$$...$$`) blocks. The
 * preview renders the markdown plain-text and inline-renders each
 * LaTeX block via KaTeX. V1 doesn't run a formal proof checker; the
 * grader judges substantive correctness against the rubric.
 */
export function ProofQuestion({
  onSubmit,
  isSubmitting,
}: {
  onSubmit: (markdown: string) => void;
  isSubmitting: boolean;
}) {
  const [markdown, setMarkdown] = useState("");
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!previewRef.current) return;
    previewRef.current.innerHTML = "";
    if (markdown.trim().length === 0) return;

    // Split on $$...$$ blocks. Outside the blocks: plain text. Inside:
    // KaTeX-rendered display math. This is intentionally minimal —
    // V1 doesn't ship a full markdown renderer.
    const parts = markdown.split(/(\$\$[\s\S]+?\$\$)/g);
    for (const part of parts) {
      if (part.startsWith("$$") && part.endsWith("$$")) {
        const expr = part.slice(2, -2).trim();
        const span = document.createElement("div");
        span.className = "my-2";
        try {
          katex.render(expr, span, {
            throwOnError: false,
            displayMode: true,
          });
        } catch {
          span.textContent = expr;
        }
        previewRef.current.appendChild(span);
      } else if (part.trim().length > 0) {
        const p = document.createElement("p");
        p.className = "text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap";
        p.textContent = part;
        previewRef.current.appendChild(p);
      }
    }
  }, [markdown]);

  return (
    <div className="space-y-3">
      <textarea
        value={markdown}
        onChange={(e) => setMarkdown(e.target.value)}
        disabled={isSubmitting}
        placeholder="Write your proof. Wrap math in $$ ... $$ for typeset rendering."
        rows={10}
        className="w-full rounded-lg border border-border/60 bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none resize-vertical"
      />

      <div className="rounded-lg border border-border/60 bg-muted/30 px-4 py-3 min-h-[80px]">
        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-2">
          Preview
        </p>
        {markdown.trim().length === 0 ? (
          <p className="text-xs text-muted-foreground italic">
            Preview appears here.
          </p>
        ) : (
          <div ref={previewRef} />
        )}
      </div>

      <Button
        size="lg"
        onClick={() => onSubmit(markdown)}
        disabled={isSubmitting || markdown.trim().length === 0}
        className="w-full rounded-xl font-bold text-base"
      >
        {isSubmitting ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          "Submit proof"
        )}
      </Button>
    </div>
  );
}
