"use client";

import { useState } from "react";
import Link from "next/link";
import { Sparkles, Target, ArrowRight, Loader2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/**
 * UX Wave 2 — concept popover with §19.2 detail.
 *
 * Hover/click affordance over a concept on the path mountain. Surfaces:
 *   - pKnown ± SE (BKT posterior + standard error)
 *   - last attempted timestamp
 *   - up to 3 similar past mistakes (Phase 4 retrieval)
 *   - "Generate a question" CTA → POST to Examiner
 *
 * Pure shell — accepts all data via props so it can be slotted into
 * either the SVG mountain or the new 3D scene in W7.
 */

export type ConceptPopoverPayload = {
  conceptId: string;
  conceptName: string;
  pKnown: number;
  standardError: number;
  /** ISO timestamp of last attempt. */
  lastAttemptedAt: string | null;
  /** Up to 3 short snippets of similar past mistakes. */
  similarMistakes: string[];
  /** Course context for the "generate a question" deep-link. */
  courseId: string;
};

export function ConceptPopoverV2({
  payload,
  children,
}: {
  payload: ConceptPopoverPayload;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="contents">{children}</PopoverTrigger>
      <PopoverContent
        align="center"
        sideOffset={8}
        className="w-80 p-0 rounded-card border border-border shadow-depth-3 overflow-hidden"
      >
        <Body payload={payload} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

function Body({
  payload,
  onClose,
}: {
  payload: ConceptPopoverPayload;
  onClose: () => void;
}) {
  const masteryPct = Math.round(payload.pKnown * 100);
  const sePct = Math.round(payload.standardError * 100);
  const tier =
    payload.pKnown >= 0.85 ? "mastered" : payload.pKnown >= 0.6 ? "proficient" : "learning";
  return (
    <div className="space-y-0">
      <header className="bg-surface-warm p-4 border-b border-border">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
          Concept · {payload.courseId.slice(-6)}
        </p>
        <p className="mt-0.5 text-base font-bold text-ink-strong tracking-tight">
          {payload.conceptName}
        </p>
        <div className="mt-3 flex items-center gap-3 text-xs">
          <Badge
            variant="outline"
            className={cn(
              "rounded-pill text-[10px] font-bold uppercase tracking-widest border-transparent",
              tier === "mastered" && "bg-progress-soft text-progress-deep",
              tier === "proficient" && "bg-summit-soft text-summit",
              tier === "learning" && "bg-momentum-soft text-momentum-deep",
            )}
          >
            {tier}
          </Badge>
          <span className="font-mono tabular-nums text-ink-strong">
            {masteryPct}%
          </span>
          <span className="text-ink-muted">±{sePct}%</span>
        </div>
        <PMeter pKnown={payload.pKnown} se={payload.standardError} />
      </header>

      <div className="p-4 space-y-3">
        {payload.lastAttemptedAt && (
          <p className="text-[12px] text-ink-muted flex items-center gap-1.5">
            <Target className="h-3 w-3" />
            Last attempted{" "}
            <span className="font-medium text-ink">
              {timeAgo(new Date(payload.lastAttemptedAt))}
            </span>
          </p>
        )}
        {payload.similarMistakes.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
              Similar past mistakes
            </p>
            <ul className="space-y-1">
              {payload.similarMistakes.slice(0, 3).map((m, i) => (
                <li key={i} className="text-[12px] text-ink leading-snug pl-2 border-l-2 border-border">
                  {m}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <GenerateQuestionButton
            courseId={payload.courseId}
            conceptId={payload.conceptId}
            onSuccess={onClose}
          />
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="rounded-pill text-[12px] gap-1"
          >
            <Link
              href={`/student/courses/${payload.courseId}/mastery-path/today`}
              prefetch={false}
            >
              Open <ArrowRight className="h-3 w-3" />
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

function PMeter({ pKnown, se }: { pKnown: number; se: number }) {
  const center = pKnown * 100;
  const lo = Math.max(0, (pKnown - se) * 100);
  const hi = Math.min(100, (pKnown + se) * 100);
  return (
    <div className="mt-3 relative h-2 rounded-pill bg-muted overflow-hidden">
      <div
        className="absolute inset-y-0 bg-momentum-soft"
        style={{ left: `${lo}%`, width: `${hi - lo}%` }}
      />
      <div
        className="absolute inset-y-0 bg-progress"
        style={{ width: `${center}%` }}
      />
      <div
        className="absolute inset-y-0 w-[2px] bg-ink-strong"
        style={{ left: `${center}%` }}
      />
    </div>
  );
}

function GenerateQuestionButton({
  courseId,
  conceptId,
  onSuccess,
}: {
  courseId: string;
  conceptId: string;
  onSuccess: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function fire() {
    setBusy(true);
    try {
      const r = await fetch(
        `/api/student/concepts/${conceptId}/generate-question`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ courseId }),
        },
      );
      if (!r.ok) throw new Error(await r.text());
      const j = (await r.json()) as { sessionUrl?: string };
      toast.success("Atlas wrote you a question.");
      onSuccess();
      if (j.sessionUrl) router.push(j.sessionUrl);
      else router.push(`/student/courses/${courseId}/mastery-path/today`);
    } catch (err) {
      toast.error("Couldn't generate one — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      type="button"
      size="sm"
      onClick={fire}
      disabled={busy}
      className="rounded-pill brand-gradient text-white border-0 text-[12px] gap-1.5 flex-1"
    >
      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
      <Wand2 className="h-3 w-3" />
      Generate a question
    </Button>
  );
}

function timeAgo(d: Date): string {
  const ms = Date.now() - d.getTime();
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
