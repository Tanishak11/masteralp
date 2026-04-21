"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Wand2, ExternalLink, ShieldAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface Change {
  path: string;
  unifiedDiff: string;
  originalContent: string | null;
  newContent: string;
  stats: { added: number; removed: number; hunks: number };
}

interface Proposal {
  rationale: string;
  changes: Change[];
  generatedAt: string;
}

interface Props {
  bugId: string;
  bugTitle: string;
  bugPriority: "HIGH" | "MEDIUM" | "LOW" | null;
  proposal: Proposal | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BugFixProposalDialog({
  bugId,
  bugTitle,
  bugPriority,
  proposal: initialProposal,
  open,
  onOpenChange,
}: Props) {
  const router = useRouter();
  const [proposal, setProposal] = useState<Proposal | null>(initialProposal);
  const [generating, setGenerating] = useState(false);
  const [opening, setOpening] = useState(false);
  const [reviewed, setReviewed] = useState(false);

  async function generate() {
    setGenerating(true);
    try {
      const res = await fetch(`/api/admin/bugs/${bugId}/propose-fix`, { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to draft fix");
      }
      const body = await res.json();
      setProposal(body.bug.aiProposal as Proposal);
      toast.success("Draft ready — review the diff below");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Draft failed");
    } finally {
      setGenerating(false);
    }
  }

  async function openPr() {
    if (!reviewed) return;
    setOpening(true);
    try {
      const res = await fetch(`/api/admin/bugs/${bugId}/open-pr`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Failed to open PR");
      toast.success(body.prUrl ? `PR opened: ${body.prUrl}` : "PR opened");
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Open PR failed");
    } finally {
      setOpening(false);
    }
  }

  const canDraft = bugPriority === "LOW";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Draft fix — {bugTitle}</DialogTitle>
          <DialogDescription>
            AI proposes a unified diff. You review each hunk and click Open PR. Nothing
            is pushed automatically.
          </DialogDescription>
        </DialogHeader>

        {!canDraft && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              Auto-draft only works on LOW-priority bugs (current: {bugPriority ?? "untriaged"}).
              This is a safety guardrail.
            </div>
          </div>
        )}

        {!proposal && canDraft && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Claude will read the bug, any files matched by the route pattern, and
              return a unified diff. Hard limits: 3 files max, 8 hunks per file, 200
              changed lines per file, no auth/middleware/schema edits.
            </p>
            <Button onClick={generate} disabled={generating}>
              {generating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="mr-2 h-4 w-4" />
              )}
              Draft fix with AI
            </Button>
          </div>
        )}

        {proposal && (
          <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-2">
            <section>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                Rationale
              </h3>
              <p className="text-sm">{proposal.rationale || "(empty)"}</p>
            </section>

            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                Changes ({proposal.changes.length} file{proposal.changes.length === 1 ? "" : "s"})
              </h3>
              {proposal.changes.map((c) => (
                <DiffBlock key={c.path} change={c} />
              ))}
            </section>

            <section className="space-y-2 border-t border-border pt-3">
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={reviewed}
                  onChange={(e) => setReviewed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I&apos;ve reviewed every hunk above and confirm the changes are safe
                  to push as a draft PR (I&apos;ll still review the PR on GitHub before merging).
                </span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={openPr} disabled={!reviewed || opening}>
                  {opening ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <ExternalLink className="mr-2 h-4 w-4" />
                  )}
                  Open PR
                </Button>
                <Button variant="outline" onClick={generate} disabled={generating}>
                  {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Re-draft
                </Button>
              </div>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DiffBlock({ change }: { change: Change }) {
  const { added, removed, hunks } = change.stats;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-muted/40">
      <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
        <code className="text-xs">{change.path}</code>
        <Badge variant="outline" className="text-[10px]">
          {added}+ / {removed}- · {hunks} hunk{hunks === 1 ? "" : "s"}
        </Badge>
      </div>
      <pre className="overflow-x-auto p-0 text-[11px] font-mono leading-tight">
        {change.unifiedDiff.split("\n").map((line, i) => (
          <DiffLine key={i} line={line} />
        ))}
      </pre>
    </div>
  );
}

function DiffLine({ line }: { line: string }) {
  let cls = "px-3 py-0.5 whitespace-pre";
  if (line.startsWith("@@")) {
    cls = cn(cls, "bg-muted text-muted-foreground");
  } else if (line.startsWith("+++") || line.startsWith("---")) {
    cls = cn(cls, "text-muted-foreground font-semibold");
  } else if (line.startsWith("+")) {
    cls = cn(cls, "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400");
  } else if (line.startsWith("-")) {
    cls = cn(cls, "bg-destructive/10 text-destructive");
  }
  return <div className={cls}>{line || "\u00A0"}</div>;
}
