"use client";

import { ShieldCheck, ShieldAlert, AlertTriangle } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import type { VerifierStatus } from "./VerifierBadge";

export type VerifierIssue = {
  type: string;
  severity: "minor" | "moderate" | "blocking";
  evidence: string;
};

type Props = {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  status: VerifierStatus;
  issues: VerifierIssue[];
};

const SEVERITY_META: Record<
  VerifierIssue["severity"],
  { tint: string; label: string }
> = {
  minor:    { tint: "bg-thinking-soft text-thinking border-thinking/30",       label: "Minor" },
  moderate: { tint: "bg-momentum-soft text-momentum-deep border-momentum/30",  label: "Moderate" },
  blocking: { tint: "bg-destructive/10 text-destructive border-destructive/30", label: "Blocking" },
};

const STATUS_HEADER: Record<
  VerifierStatus,
  { icon: typeof ShieldCheck; tint: string; title: string; subtitle: string }
> = {
  "pass": {
    icon: ShieldCheck,
    tint: "text-progress-deep",
    title: "Atlas verified this answer",
    subtitle: "The verifier ran a self-check pass and didn't flag anything.",
  },
  "warning": {
    icon: ShieldAlert,
    tint: "text-momentum-deep",
    title: "Atlas flagged a caveat",
    subtitle: "The verifier raised concerns. Take a look — the answer may still be useful with one tweak.",
  },
  "needs-review": {
    icon: AlertTriangle,
    tint: "text-destructive",
    title: "Pending human review",
    subtitle: "Atlas wasn't confident. Your professor will look at this; the answer is held until cleared.",
  },
};

export function VerifierIssueSheet({ open, onOpenChange, status, issues }: Props) {
  const header = STATUS_HEADER[status];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 overflow-y-auto">
        <SheetHeader className="border-b border-border p-6 pb-5 space-y-3 bg-surface-warm">
          <div className="flex items-start gap-3">
            <AtlasMascot
              pose={status === "pass" ? "celebrating" : "thinking"}
              size={48}
              animate
            />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
                <header.icon className={cn("h-3 w-3", header.tint)} strokeWidth={2.4} />
                Verifier
              </p>
              <SheetTitle className="text-base leading-snug font-bold tracking-tight">
                {header.title}
              </SheetTitle>
            </div>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">{header.subtitle}</p>
        </SheetHeader>

        <div className="p-6 space-y-4">
          {issues.length === 0 ? (
            <p className="text-sm text-ink-muted">No specific issues recorded.</p>
          ) : (
            <ul className="space-y-3">
              {issues.map((issue, i) => {
                const meta = SEVERITY_META[issue.severity];
                return (
                  <li
                    key={i}
                    className="rounded-card border border-border bg-card p-4 shadow-depth-1 space-y-2"
                  >
                    <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                      <Badge
                        variant="outline"
                        className={cn(
                          "rounded-pill text-[10px] font-bold uppercase tracking-widest",
                          meta.tint,
                        )}
                      >
                        {meta.label}
                      </Badge>
                      <span>{issue.type}</span>
                    </div>
                    <p className="text-sm text-ink leading-relaxed">{issue.evidence}</p>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-[11px] text-ink-subtle leading-relaxed pt-2 border-t border-border">
            Atlas's self-verification pass runs after every council answer.
            "Caveat" means the answer is usable but worth double-checking.
            "Pending review" sends it to your professor's queue automatically.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
