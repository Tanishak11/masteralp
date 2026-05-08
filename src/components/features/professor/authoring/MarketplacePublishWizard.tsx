"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Store, Sparkles, Loader2, Check, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

/**
 * UX Wave 4 — marketplace publish wizard.
 *
 * Three-step inline wizard:
 *   1. Pick what to publish (Question Bank or Concept Graph)
 *   2. Title + description + tags
 *   3. Confirm + publish (POST /api/professor/courses/[id]/marketplace/publish)
 *
 * The wizard collapses to a single "Publish to marketplace" CTA when
 * idle. Step indicators are calm dots; published items show a success
 * badge inline.
 */

type Props = {
  courseId: string;
  /** When true, the course already has a published listing — show its meta. */
  existingListing?: { id: string; kind: string; adoptionCount: number } | null;
};

type Step = 0 | 1 | 2;

const KINDS = [
  { value: "QUESTION_BANK",  label: "Question bank",  blurb: "Share your curated questions" },
  { value: "CONCEPT_GRAPH",  label: "Concept graph",  blurb: "Share your taxonomy + prerequisites" },
] as const;

export function MarketplacePublishWizard({ courseId, existingListing }: Props) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>(0);
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("QUESTION_BANK");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  function reset() {
    setStep(0);
    setKind("QUESTION_BANK");
    setTitle("");
    setDescription("");
    setTags("");
    setOpen(false);
  }

  async function publish() {
    setBusy(true);
    try {
      const r = await fetch(
        `/api/professor/courses/${courseId}/marketplace/publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind,
            title: title.trim(),
            description: description.trim(),
            tags: tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          }),
        },
      );
      if (!r.ok) throw new Error(await r.text());
      toast.success("Published to the marketplace.");
      reset();
      router.refresh();
    } catch (err) {
      toast.error("Couldn't publish — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <article className="rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
          <Store className="h-3 w-3 text-summit" />
          Marketplace
        </p>
        <h3 className="text-base font-bold tracking-tight text-ink-strong">
          Share your work
        </h3>
        <p className="text-xs text-ink-muted leading-snug">
          Other professors can adopt your question bank or concept graph
          into their courses. You stay attributed; their students never
          see your name unless you opt in.
        </p>
        {existingListing ? (
          <div className="rounded-tile border border-summit/30 bg-summit-soft p-3 flex items-center gap-2">
            <Check className="h-3.5 w-3.5 text-summit" />
            <p className="text-[12px] text-momentum-deep flex-1">
              Already published — <span className="font-mono">{existingListing.kind}</span>{" "}
              · {existingListing.adoptionCount} adoption{existingListing.adoptionCount === 1 ? "" : "s"}
            </p>
          </div>
        ) : null}
        <Button
          type="button"
          onClick={() => setOpen(true)}
          size="sm"
          className="rounded-pill brand-gradient text-white border-0 shadow-depth-1 gap-1.5"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Publish to marketplace
        </Button>
      </article>
    );
  }

  return (
    <article className="rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-4">
      <header className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
          <Store className="h-3 w-3 text-summit" />
          Publish wizard · step {step + 1} of 3
        </p>
        <button type="button" onClick={reset} className="text-[11px] text-ink-muted hover:text-ink">
          Cancel
        </button>
      </header>

      <div className="flex items-center gap-1">
        {([0, 1, 2] as Step[]).map((s) => (
          <span
            key={s}
            className={cn(
              "h-1.5 flex-1 rounded-pill transition-all",
              s <= step ? "bg-progress" : "bg-muted",
            )}
          />
        ))}
      </div>

      {step === 0 && (
        <>
          <h3 className="text-base font-bold tracking-tight text-ink-strong">
            What are you sharing?
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {KINDS.map((k) => (
              <button
                key={k.value}
                type="button"
                onClick={() => setKind(k.value)}
                className={cn(
                  "rounded-card border p-4 text-left transition-all duration-150 ease-snap",
                  kind === k.value
                    ? "border-summit/40 bg-summit-soft text-momentum-deep shadow-depth-1"
                    : "border-border hover:border-summit/30 hover:bg-summit-soft/40 text-ink",
                )}
              >
                <p className="text-sm font-bold">{k.label}</p>
                <p className="text-xs opacity-70 mt-0.5">{k.blurb}</p>
              </button>
            ))}
          </div>
          <Button
            type="button"
            onClick={() => setStep(1)}
            size="sm"
            className="rounded-pill brand-gradient text-white border-0 shadow-depth-1 gap-1.5 ml-auto"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </>
      )}

      {step === 1 && (
        <>
          <h3 className="text-base font-bold tracking-tight text-ink-strong">
            Describe the listing
          </h3>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="mp-title" className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Title
              </Label>
              <Input
                id="mp-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. CS 47 Big-O & Recursion bank"
                maxLength={120}
                className="rounded-tile"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-desc" className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Description
              </Label>
              <Textarea
                id="mp-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="What's in the bank, who it's for, how you used it…"
                maxLength={500}
                className="rounded-tile"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-tags" className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Tags (comma-separated)
              </Label>
              <Input
                id="mp-tags"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="cs101, dsa, recursion"
                className="rounded-tile"
              />
            </div>
          </div>
          <div className="flex items-center justify-between">
            <Button type="button" variant="ghost" size="sm" onClick={() => setStep(0)}>
              Back
            </Button>
            <Button
              type="button"
              onClick={() => setStep(2)}
              disabled={title.trim().length < 3}
              size="sm"
              className="rounded-pill brand-gradient text-white border-0 shadow-depth-1 gap-1.5"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h3 className="text-base font-bold tracking-tight text-ink-strong">Ready to publish?</h3>
          <div className="rounded-tile border border-border bg-card p-3 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">Preview</p>
            <Badge
              variant="outline"
              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-summit/30 bg-summit-soft text-momentum-deep"
            >
              {kind === "QUESTION_BANK" ? "Question bank" : "Concept graph"}
            </Badge>
            <p className="text-base font-bold tracking-tight text-ink-strong">{title}</p>
            <p className="text-xs text-ink leading-snug">{description}</p>
            {tags.trim().length > 0 && (
              <p className="text-[10px] text-ink-subtle font-mono">
                {tags
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean)
                  .map((t) => `#${t}`)
                  .join(" ")}
              </p>
            )}
          </div>
          <div className="flex items-center justify-between">
            <Button type="button" variant="ghost" size="sm" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              type="button"
              onClick={publish}
              disabled={busy}
              size="sm"
              className="rounded-pill brand-gradient text-white border-0 shadow-depth-1 gap-1.5"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Publish
            </Button>
          </div>
        </>
      )}
    </article>
  );
}
