"use client";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Sparkles } from "lucide-react";

/**
 * UX Wave 4 — generic Class-Brain evidence sheet.
 *
 * Every Class Brain tile has a clickable detail surface. This sheet is
 * the shared chrome — the parent supplies the title, body, and an
 * optional list of evidence rows.
 */

export type EvidenceItem = {
  id: string;
  label: string;
  detail?: string | null;
  rightChip?: string | null;
};

type Props = {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  title: string;
  subtitle?: string | null;
  /** Optional items rendered as a stacked list. */
  items?: EvidenceItem[];
  /** Optional free-form body. */
  children?: React.ReactNode;
};

export function EvidenceSheet({ open, onOpenChange, title, subtitle, items, children }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 overflow-y-auto">
        <SheetHeader className="border-b border-border p-6 pb-5 space-y-2 bg-surface-warm">
          <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-thinking" />
            Evidence
          </p>
          <SheetTitle className="text-base leading-snug font-bold tracking-tight">
            {title}
          </SheetTitle>
          {subtitle && (
            <p className="text-xs text-ink-muted leading-relaxed">{subtitle}</p>
          )}
        </SheetHeader>
        <div className="p-6 space-y-4">
          {items && items.length > 0 && (
            <ul className="space-y-2">
              {items.map((it) => (
                <li
                  key={it.id}
                  className="rounded-tile border border-border bg-card p-3 flex items-start gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink-strong">{it.label}</p>
                    {it.detail && (
                      <p className="mt-0.5 text-xs text-ink-muted leading-snug">{it.detail}</p>
                    )}
                  </div>
                  {it.rightChip && (
                    <Badge
                      variant="outline"
                      className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted shrink-0"
                    >
                      {it.rightChip}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
          {children}
          <p className="text-[11px] text-ink-subtle leading-relaxed pt-2 border-t border-border">
            Anonymized IDs deanonymize only when you explicitly flag the
            student for intervention. The deanonymize action fires an
            audit event your university admin can see.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
