"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Award,
  Star,
  Eye,
  ExternalLink,
  Briefcase,
  Download,
  Shield,
  ArrowRight,
} from "lucide-react";
import { format } from "date-fns";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

/**
 * UX Wave 5 — verifiable mastery credential card.
 *
 * Replaces the legacy CredentialCard with a polished version that
 * carries the seal, level (1–5 stars), evidence summary, and four
 * actions: Verify, Export LinkedIn, Export PDF, Export W3C VC.
 *
 * Each export hits a thin endpoint that wraps the existing jose
 * ed25519 signer. The W3C VC export returns a JSON-LD document with
 * `@context: ["https://www.w3.org/ns/credentials/v2"]`.
 */

export type CredentialEvidenceLite = {
  universalConceptName: string;
  pKnown: number;
  sourceCourseCodes: string[];
  counts: {
    answeredQuestions: number;
    workAnalyses: number;
    adaptiveTests: number;
    contributingCourses: number;
  };
  lastEvidenceAt: string;
};

export type CredentialCardV2Props = {
  credentialId: string;
  level: 1 | 2 | 3 | 4 | 5;
  universalConceptName: string;
  issuedAt: string;
  evidence: CredentialEvidenceLite;
  verificationCount: number;
  /** When viewer is the credential owner, show a Privacy toggle. */
  isOwner?: boolean;
  /** Professor co-sign metadata. */
  professorName?: string | null;
};

const LEVEL_TINT: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "from-thinking-soft to-thinking-soft border-thinking/30",
  2: "from-progress-soft to-thinking-soft border-progress/30",
  3: "from-progress-soft to-progress-soft border-progress/30",
  4: "from-summit-soft to-progress-soft border-summit/30",
  5: "from-summit-soft to-momentum-soft border-summit/40",
};

export function CredentialCardV2({
  credentialId,
  level,
  universalConceptName,
  issuedAt,
  evidence,
  verificationCount,
  isOwner,
  professorName,
}: CredentialCardV2Props) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  async function exportTo(kind: "linkedin" | "pdf" | "w3c-vc") {
    setExporting(kind);
    try {
      const r = await fetch(`/api/credentials/${credentialId}/export?kind=${kind}`);
      if (!r.ok) throw new Error(await r.text());
      if (kind === "linkedin") {
        const j = (await r.json()) as { url?: string };
        if (j.url) window.open(j.url, "_blank", "noopener,noreferrer");
      } else {
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = kind === "pdf" ? `credential-${credentialId}.pdf` : `credential-${credentialId}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
      toast.success(`Exported as ${kind === "w3c-vc" ? "W3C VC" : kind.toUpperCase()}.`);
    } catch (err) {
      toast.error("Export failed — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setExporting(null);
    }
  }

  return (
    <>
      <article
        className={cn(
          "group relative rounded-pebble border-2 bg-gradient-to-br p-5 shadow-depth-1",
          "transition-shadow ease-snap hover:shadow-depth-2",
          LEVEL_TINT[level],
        )}
      >
        <div className="absolute inset-0 rounded-pebble pointer-events-none">
          <div
            className="absolute inset-0 rounded-pebble opacity-30"
            style={{
              background:
                "radial-gradient(circle at 80% 0%, color-mix(in oklab, var(--accent-summit) 30%, transparent), transparent 50%)",
            }}
          />
        </div>

        <header className="relative flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
              <Award className="h-3 w-3 text-summit" />
              Verified mastery
            </p>
            <p className="mt-1 text-base font-bold tracking-tight text-ink-strong leading-snug">
              {universalConceptName}
            </p>
            {professorName && (
              <p className="text-[11px] text-ink-muted mt-1">
                Co-signed by <span className="font-semibold">{professorName}</span>
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-1">
            <div className="flex gap-0.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  className={cn(
                    "h-3.5 w-3.5",
                    i < level ? "fill-summit text-summit" : "text-ink-subtle",
                  )}
                  strokeWidth={2}
                />
              ))}
            </div>
            <p className="text-[10px] uppercase font-bold tracking-widest text-ink-muted">
              Level {level}
            </p>
          </div>
        </header>

        <div className="relative mt-4 grid grid-cols-3 gap-2 text-center">
          <Stat label="pKnown" value={`${(evidence.pKnown * 100).toFixed(0)}%`} />
          <Stat
            label="Sources"
            value={evidence.counts.contributingCourses.toString()}
          />
          <Stat label="Questions" value={evidence.counts.answeredQuestions.toString()} />
        </div>

        {evidence.sourceCourseCodes.length > 0 && (
          <div className="relative mt-3 flex flex-wrap gap-1">
            {evidence.sourceCourseCodes.slice(0, 4).map((c) => (
              <Badge
                key={c}
                variant="outline"
                className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
              >
                {c}
              </Badge>
            ))}
          </div>
        )}

        <div className="relative mt-4 flex items-center justify-between gap-2 flex-wrap">
          <p className="text-[11px] text-ink-muted">
            Issued {format(new Date(issuedAt), "MMM d, yyyy")}
          </p>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-thinking hover:text-thinking/80"
          >
            <Eye className="h-3 w-3" />
            View · {verificationCount} verifications
          </button>
        </div>
      </article>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md p-0 overflow-y-auto">
          <SheetHeader className="border-b border-border p-6 pb-5 space-y-3 bg-surface-warm">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-summit-soft text-summit shrink-0">
                <Award className="h-5 w-5" strokeWidth={2.4} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                  Credential
                </p>
                <SheetTitle className="text-base leading-snug font-bold tracking-tight">
                  {universalConceptName}
                </SheetTitle>
                <p className="text-xs text-ink-muted mt-0.5">
                  Level {level} · issued{" "}
                  {format(new Date(issuedAt), "MMM d, yyyy")}
                </p>
              </div>
            </div>
          </SheetHeader>
          <div className="p-6 space-y-4">
            <section className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Evidence
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Questions" value={evidence.counts.answeredQuestions.toString()} />
                <Stat label="Adaptive tests" value={evidence.counts.adaptiveTests.toString()} />
                <Stat label="Work analyses" value={evidence.counts.workAnalyses.toString()} />
                <Stat label="Courses" value={evidence.counts.contributingCourses.toString()} />
              </div>
              <p className="text-[11px] text-ink-muted">
                Latest evidence:{" "}
                {format(new Date(evidence.lastEvidenceAt), "MMM d, yyyy")}
              </p>
            </section>

            <section className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Actions
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="rounded-pill border-border gap-1.5"
                >
                  <Link href={`/verify/${credentialId}`} target="_blank">
                    <Shield className="h-3 w-3" />
                    Verify
                    <ExternalLink className="h-3 w-3 ml-auto opacity-60" />
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={exporting !== null}
                  onClick={() => exportTo("linkedin")}
                  className="rounded-pill border-border gap-1.5"
                >
                  <Briefcase className="h-3 w-3" />
                  LinkedIn
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={exporting !== null}
                  onClick={() => exportTo("pdf")}
                  className="rounded-pill border-border gap-1.5"
                >
                  <Download className="h-3 w-3" />
                  PDF
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={exporting !== null}
                  onClick={() => exportTo("w3c-vc")}
                  className="rounded-pill border-border gap-1.5"
                >
                  <Download className="h-3 w-3" />
                  W3C VC
                </Button>
              </div>
            </section>

            {isOwner && (
              <p className="text-[11px] text-ink-subtle leading-relaxed pt-2 border-t border-border flex items-start gap-2">
                <ArrowRight className="h-3 w-3 mt-0.5 shrink-0" />
                Privacy controls (public / link-only / private) land in W6.
                Right now every credential on a public handle is
                publicly visible.
              </p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-tile border border-border bg-card p-3">
      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
        {label}
      </p>
      <p className="mt-0.5 text-base font-bold tabular-nums text-ink-strong">{value}</p>
    </div>
  );
}
