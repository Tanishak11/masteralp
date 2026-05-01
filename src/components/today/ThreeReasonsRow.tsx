import { Target, Calendar, BookOpen, Library, Brain } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 1 — Tier 2 "three reasons we picked this" chip row.
 *
 * Picks the three most-grounded evidence sources from the planner output
 * and renders each as a compact chip card. The order is fixed (mastery →
 * deadline → assessment → material → memory) and we surface up to three
 * non-null entries.
 */

export type EvidencePayload = {
  fromAssessment: string | null;
  fromMaterial: string | null;
  fromMastery: string | null;
  fromDeadline: string | null;
  fromMemory: string | null;
  confidencePct: number;
};

const ORDER: Array<{
  key: keyof EvidencePayload;
  label: string;
  icon: typeof Target;
  tint: string;
}> = [
  { key: "fromMastery",    label: "Weakness",  icon: Target,   tint: "text-progress-deep" },
  { key: "fromDeadline",   label: "Deadline",  icon: Calendar, tint: "text-momentum-deep" },
  { key: "fromAssessment", label: "Trace",     icon: Library,  tint: "text-thinking" },
  { key: "fromMaterial",   label: "Material",  icon: BookOpen, tint: "text-summit" },
  { key: "fromMemory",     label: "Memory",    icon: Brain,    tint: "text-ink" },
];

export function ThreeReasonsRow({ evidence }: { evidence: EvidencePayload }) {
  const reasons = ORDER.filter((r) => evidence[r.key]).slice(0, 3) as Array<
    (typeof ORDER)[number]
  >;
  if (reasons.length === 0) return null;
  return (
    <section aria-labelledby="three-reasons">
      <h2
        id="three-reasons"
        className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted mb-3"
      >
        Three reasons we picked this
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {reasons.map((r, i) => {
          const text = evidence[r.key];
          if (!text) return null;
          return (
            <article
              key={r.key}
              className={cn(
                "rounded-card border border-border bg-card p-4 shadow-depth-1 hover:shadow-depth-2",
                "transition-shadow ease-snap animate-in-up",
                `stagger-${i + 1}`,
              )}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-pill bg-secondary",
                    r.tint,
                  )}
                >
                  <r.icon className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
                <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                  {r.label}
                </p>
              </div>
              <p className="mt-3 text-sm leading-snug text-ink line-clamp-3">
                {text}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
