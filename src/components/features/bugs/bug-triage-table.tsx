"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
  XCircle,
  PlayCircle,
  Wand2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BugFixProposalDialog } from "@/components/features/bugs/bug-fix-proposal-dialog";

type Priority = "HIGH" | "MEDIUM" | "LOW" | null;
type Status =
  | "OPEN"
  | "TRIAGED"
  | "IN_PROGRESS"
  | "PR_DRAFTED"
  | "RESOLVED"
  | "WONTFIX"
  | "DUPLICATE";

export interface BugRow {
  id: string;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  category: string | null;
  pageUrl: string;
  route: string | null;
  userAgent: string | null;
  aiSummary: string | null;
  aiRationale: string | null;
  aiTriagedAt: string | null;
  aiProposal: {
    rationale: string;
    changes: {
      path: string;
      unifiedDiff: string;
      originalContent: string | null;
      newContent: string;
      stats: { added: number; removed: number; hunks: number };
    }[];
    generatedAt: string;
  } | null;
  prUrl: string | null;
  createdAt: string;
  reporter: { name: string; email: string; role: string } | null;
}

const PRIORITY_CLASS: Record<Exclude<Priority, null> | "NONE", string> = {
  HIGH: "bg-destructive/10 text-destructive border-destructive/30",
  MEDIUM: "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400",
  LOW: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
  NONE: "bg-muted text-muted-foreground border-border",
};

const STATUS_LABEL: Record<Status, string> = {
  OPEN: "Open",
  TRIAGED: "Triaged",
  IN_PROGRESS: "In progress",
  PR_DRAFTED: "PR drafted",
  RESOLVED: "Resolved",
  WONTFIX: "Won't fix",
  DUPLICATE: "Duplicate",
};

export function BugTriageTable({ bugs }: { bugs: BugRow[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (bugs.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No bug reports yet. The floating &ldquo;Report a bug&rdquo; button is live on all dashboards.
      </p>
    );
  }

  return (
    <div className="divide-y divide-border">
      <div className="hidden grid-cols-[80px_1fr_120px_120px_100px_120px] gap-3 px-1 pb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70 md:grid">
        <span>Priority</span>
        <span>Title</span>
        <span>Category</span>
        <span>Reporter</span>
        <span>Age</span>
        <span>Actions</span>
      </div>
      {bugs.map((bug) => (
        <BugTriageRow
          key={bug.id}
          bug={bug}
          expanded={expandedId === bug.id}
          onToggle={() =>
            setExpandedId((cur) => (cur === bug.id ? null : bug.id))
          }
        />
      ))}
    </div>
  );
}

function BugTriageRow({
  bug,
  expanded,
  onToggle,
}: {
  bug: BugRow;
  expanded: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [triaging, setTriaging] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);

  const age = formatAge(bug.createdAt);
  const priorityKey = bug.priority ?? "NONE";

  async function triage() {
    setTriaging(true);
    try {
      const res = await fetch(`/api/admin/bugs/${bug.id}/triage`, { method: "POST" });
      if (!res.ok) throw new Error("Triage failed");
      toast.success("Triaged");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Triage failed");
    } finally {
      setTriaging(false);
    }
  }

  function updateStatus(status: Status) {
    startTransition(async () => {
      try {
        const res = await fetch(`/api/admin/bugs/${bug.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        if (!res.ok) throw new Error("Update failed");
        toast.success(`Marked ${STATUS_LABEL[status].toLowerCase()}`);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Update failed");
      }
    });
  }

  return (
    <div className="py-2.5">
      <button
        type="button"
        onClick={onToggle}
        className="grid w-full grid-cols-[auto_1fr] items-start gap-3 text-left md:grid-cols-[80px_1fr_120px_120px_100px_120px]"
      >
        <Badge variant="outline" className={cn("justify-center", PRIORITY_CLASS[priorityKey])}>
          {bug.priority ?? "—"}
        </Badge>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-medium">
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate">{bug.title}</span>
          </div>
          {bug.aiSummary && (
            <p className="ml-5 mt-0.5 truncate text-xs text-muted-foreground">
              {bug.aiSummary}
            </p>
          )}
          <div className="ml-5 mt-1 flex flex-wrap items-center gap-2 md:hidden">
            <StatusPill status={bug.status} />
            <span className="text-[11px] text-muted-foreground">{age}</span>
            {bug.reporter && (
              <span className="text-[11px] text-muted-foreground truncate">
                {bug.reporter.name}
              </span>
            )}
          </div>
        </div>
        <span className="hidden truncate text-xs text-muted-foreground md:block">
          {bug.category ?? "—"}
        </span>
        <span className="hidden truncate text-xs text-muted-foreground md:block">
          {bug.reporter
            ? `${bug.reporter.name} (${bug.reporter.role.toLowerCase()})`
            : "—"}
        </span>
        <span className="hidden text-xs text-muted-foreground md:block">{age}</span>
        <div className="hidden md:block">
          <StatusPill status={bug.status} />
        </div>
      </button>

      {expanded && (
        <div className="ml-5 mt-3 space-y-3 rounded-lg border border-border bg-muted/30 p-3 text-xs">
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
              Description
            </p>
            <pre className="whitespace-pre-wrap break-words font-mono text-xs text-foreground">
              {bug.description}
            </pre>
          </div>

          {bug.aiRationale && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                AI rationale
              </p>
              <p className="text-foreground">{bug.aiRationale}</p>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <MetaField label="Page URL" value={bug.pageUrl} isLink />
            <MetaField label="Route" value={bug.route} />
            <MetaField label="Reporter" value={bug.reporter ? `${bug.reporter.name} <${bug.reporter.email}>` : null} />
            <MetaField label="User agent" value={bug.userAgent} />
            <MetaField label="Triaged at" value={bug.aiTriagedAt ? new Date(bug.aiTriagedAt).toLocaleString() : null} />
            <MetaField label="Filed" value={new Date(bug.createdAt).toLocaleString()} />
          </div>

          {bug.prUrl && (
            <a
              href={bug.prUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              View PR <ExternalLink className="h-3 w-3" />
            </a>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {!bug.aiTriagedAt && (
              <Button size="sm" onClick={triage} disabled={triaging}>
                {triaging ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                )}
                Triage with AI
              </Button>
            )}
            {bug.aiTriagedAt && (
              <Button size="sm" variant="outline" onClick={triage} disabled={triaging}>
                {triaging ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                )}
                Re-triage
              </Button>
            )}
            {bug.status !== "IN_PROGRESS" && bug.status !== "RESOLVED" && bug.status !== "WONTFIX" && (
              <Button size="sm" variant="outline" onClick={() => updateStatus("IN_PROGRESS")} disabled={isPending}>
                <PlayCircle className="mr-1.5 h-3.5 w-3.5" /> In progress
              </Button>
            )}
            {bug.status !== "RESOLVED" && (
              <Button size="sm" variant="outline" onClick={() => updateStatus("RESOLVED")} disabled={isPending}>
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Resolve
              </Button>
            )}
            {bug.status !== "WONTFIX" && (
              <Button size="sm" variant="outline" onClick={() => updateStatus("WONTFIX")} disabled={isPending}>
                <XCircle className="mr-1.5 h-3.5 w-3.5" /> Won&apos;t fix
              </Button>
            )}
            {bug.priority === "LOW" && bug.status !== "RESOLVED" && bug.status !== "WONTFIX" && !bug.prUrl && (
              <Button size="sm" variant="outline" onClick={() => setDraftOpen(true)}>
                <Wand2 className="mr-1.5 h-3.5 w-3.5" /> Draft fix&hellip;
              </Button>
            )}
          </div>
        </div>
      )}

      <BugFixProposalDialog
        bugId={bug.id}
        bugTitle={bug.title}
        bugPriority={bug.priority}
        proposal={bug.aiProposal}
        open={draftOpen}
        onOpenChange={setDraftOpen}
      />
    </div>
  );
}

function StatusPill({ status }: { status: Status }) {
  const muted = status === "RESOLVED" || status === "WONTFIX" || status === "DUPLICATE";
  return (
    <Badge variant="outline" className={cn("text-[10px]", muted && "text-muted-foreground")}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

function MetaField({ label, value, isLink = false }: { label: string; value: string | null; isLink?: boolean }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
        {label}
      </p>
      {isLink ? (
        <a
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-primary hover:underline"
        >
          {value}
        </a>
      ) : (
        <p className="break-all text-foreground">{value}</p>
      )}
    </div>
  );
}

function formatAge(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
