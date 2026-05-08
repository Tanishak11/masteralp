"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Pencil, Trash2, HelpCircle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { MemoryProvenanceGraph } from "./MemoryProvenanceGraph";

export type MemoryEntry = {
  id: string;
  type: "MISCONCEPTION" | "PREFERENCE" | "GOAL" | "FACT" | "BEHAVIOR";
  content: string;
  source: string;
  confidence: number;
  courseId: string | null;
  updatedAt: string;
};

const TYPE_META: Record<
  MemoryEntry["type"],
  { label: string; tint: string }
> = {
  MISCONCEPTION: { label: "Misconception", tint: "bg-destructive/10 text-destructive" },
  PREFERENCE:    { label: "Preference",    tint: "bg-momentum-soft text-momentum-deep" },
  GOAL:          { label: "Goal",          tint: "bg-progress-soft text-progress-deep" },
  FACT:          { label: "Fact",          tint: "bg-thinking-soft text-thinking" },
  BEHAVIOR:      { label: "Behavior",      tint: "bg-summit-soft   text-summit" },
};

/**
 * UX Wave 2 — single memory entry card.
 *
 * Inline edit (PATCH /api/student/memory/:id), soft delete, and "Why is
 * this here?" provenance affordance. Confidence rendered as a 5-dot
 * meter; source attribution shown as a small monospace tag.
 */
export function MemoryEntryCard({ entry }: { entry: MemoryEntry }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.content);
  const [busy, setBusy] = useState(false);
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const router = useRouter();

  const meta = TYPE_META[entry.type];
  const filled = Math.round(entry.confidence * 5);

  async function save() {
    setBusy(true);
    try {
      const r = await fetch(`/api/student/memory/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: draft.trim() }),
      });
      if (!r.ok) throw new Error(await r.text());
      toast.success("Saved.");
      setEditing(false);
      router.refresh();
    } catch (err) {
      toast.error("Couldn't save.", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function softDelete() {
    if (!window.confirm("Forget this memory?")) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/student/memory/${entry.id}`, { method: "DELETE" });
      if (!r.ok) throw new Error(await r.text());
      toast.success("Forgotten.");
      router.refresh();
    } catch (err) {
      toast.error("Couldn't forget.", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <article className="rounded-card border border-border bg-card p-4 sm:p-5 shadow-depth-1 transition-shadow ease-snap hover:shadow-depth-2">
        <div className="flex items-start gap-3">
          <Badge
            variant="outline"
            className={cn(
              "shrink-0 rounded-pill text-[10px] font-bold uppercase tracking-widest border-transparent",
              meta.tint,
            )}
          >
            {meta.label}
          </Badge>
          <div className="flex-1 min-w-0">
            {editing ? (
              <Textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                className="rounded-tile border-border focus-visible:ring-momentum/30"
              />
            ) : (
              <p className="text-base leading-relaxed text-ink-strong italic">
                "{entry.content}"
              </p>
            )}
            <div className="mt-2 flex items-center gap-3 flex-wrap text-[11px] text-ink-muted">
              <span className="font-mono">{entry.source}</span>
              <span>·</span>
              <span>{formatDistanceToNow(new Date(entry.updatedAt), { addSuffix: true })}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-0.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "inline-block h-1.5 w-1.5 rounded-full",
                      i < filled ? "bg-progress" : "bg-muted",
                    )}
                  />
                ))}
                <span className="ml-1.5 font-mono">{(entry.confidence * 100).toFixed(0)}%</span>
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 justify-end">
          {editing ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={busy}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={save}
                disabled={busy || draft.trim().length === 0}
                className="rounded-pill brand-gradient text-white border-0 gap-2"
              >
                {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                Save
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setProvenanceOpen(true)}
                className="rounded-pill text-[12px] gap-1.5 text-ink-muted hover:text-thinking"
              >
                <HelpCircle className="h-3 w-3" /> Why is this here?
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditing(true)}
                className="rounded-pill text-[12px] gap-1.5"
              >
                <Pencil className="h-3 w-3" /> Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={softDelete}
                disabled={busy}
                className="rounded-pill text-[12px] gap-1.5 text-destructive hover:text-destructive"
              >
                <Trash2 className="h-3 w-3" /> Forget
              </Button>
            </>
          )}
        </div>
      </article>
      <MemoryProvenanceGraph
        open={provenanceOpen}
        onOpenChange={setProvenanceOpen}
        memoryId={entry.id}
        memoryContent={entry.content}
      />
    </>
  );
}
