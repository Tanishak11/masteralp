"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Wand2, Loader2, Sparkles, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

/**
 * UX Wave 4 — Examiner-driven question generator.
 *
 * Lets the professor pick a concept + a desired count + an optional
 * difficulty band and POSTs to /api/professor/courses/[id]/examiner/
 * generate. Each generated question lands in the course's question bank
 * with a `source = "examiner"` tag so the prof can review before
 * publishing into an assessment.
 */

export type ConceptOption = { id: string; name: string };

type Props = {
  courseId: string;
  concepts: ConceptOption[];
};

const DIFFICULTIES = [
  { value: "EASY",   label: "Easy",   tint: "bg-progress-soft text-progress-deep border-progress/30" },
  { value: "MEDIUM", label: "Medium", tint: "bg-momentum-soft text-momentum-deep border-momentum/30" },
  { value: "HARD",   label: "Hard",   tint: "bg-destructive/10 text-destructive border-destructive/30" },
] as const;

export function GenerateQuestionsPanel({ courseId, concepts }: Props) {
  const [conceptId, setConceptId] = useState<string>(concepts[0]?.id ?? "");
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<"EASY" | "MEDIUM" | "HARD">("MEDIUM");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function generate() {
    if (!conceptId) {
      toast.error("Pick a concept first.");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(
        `/api/professor/courses/${courseId}/examiner/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conceptId, count, difficulty }),
        },
      );
      if (!r.ok) throw new Error(await r.text());
      const j = (await r.json()) as { created?: number };
      toast.success(`Atlas wrote you ${j.created ?? count} question${(j.created ?? count) === 1 ? "" : "s"}.`);
      router.refresh();
    } catch (err) {
      toast.error("Couldn't generate — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-4">
      <header>
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
          <Sparkles className="h-3 w-3 text-thinking" />
          Generate questions
        </p>
        <h3 className="mt-1 text-base font-bold tracking-tight text-ink-strong">
          Examiner-driven question writer
        </h3>
        <p className="mt-1 text-xs text-ink-muted leading-snug">
          Atlas's Examiner agent writes new questions grounded in your
          course materials. Each question lands in your bank with a
          source tag — you review + edit before adding to an assessment.
        </p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="exam-concept" className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
            Concept
          </Label>
          <select
            id="exam-concept"
            value={conceptId}
            onChange={(e) => setConceptId(e.target.value)}
            className="w-full rounded-tile border border-border bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thinking/30"
          >
            {concepts.length === 0 ? (
              <option value="">No concepts yet — set up your taxonomy first</option>
            ) : (
              concepts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            )}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="exam-count" className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
            How many
          </Label>
          <Input
            id="exam-count"
            type="number"
            min={1}
            max={20}
            value={count}
            onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
            className="rounded-tile"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
          Difficulty band
        </Label>
        <div className="inline-flex items-center gap-1 rounded-pill border border-border bg-card p-0.5 shadow-depth-1">
          {DIFFICULTIES.map((d) => {
            const isActive = d.value === difficulty;
            return (
              <button
                key={d.value}
                type="button"
                onClick={() => setDifficulty(d.value)}
                className={cn(
                  "rounded-pill px-3 py-1.5 text-[12px] font-semibold transition-all ease-snap",
                  isActive ? d.tint : "text-ink-muted hover:bg-muted/40",
                )}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <Badge
          variant="outline"
          className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
        >
          {concepts.length} concept{concepts.length === 1 ? "" : "s"} available
        </Badge>
        <Button
          type="button"
          onClick={generate}
          disabled={busy || concepts.length === 0}
          size="sm"
          className="rounded-pill brand-gradient text-white border-0 shadow-depth-1 gap-1.5"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
          Generate {count} question{count === 1 ? "" : "s"}
        </Button>
      </div>

      <p className="text-[11px] text-ink-subtle leading-relaxed flex items-start gap-2 pt-2 border-t border-border">
        <Plus className="h-3 w-3 mt-0.5 shrink-0" />
        Generated questions arrive as drafts. Approve → add to an
        assessment. Reject → Atlas notes the rejection (Phase 12 prompt
        loop uses this signal).
      </p>
    </article>
  );
}
