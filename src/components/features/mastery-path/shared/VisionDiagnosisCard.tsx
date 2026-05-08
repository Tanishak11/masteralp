"use client";

import { Check, AlertTriangle, HelpCircle, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type LineDiagnosis = {
  lineRange: string;
  content: string;
  conceptNames: string[];
  verdict:
    | "correct"
    | "minor_slip"
    | "conceptual_error"
    | "missing_step"
    | "unclear";
  suggestion: string | null;
};

export type VisionDiagnosis = {
  lineByLineDiagnosis: LineDiagnosis[];
  overallVerdict:
    | "complete_correct"
    | "mostly_correct_minor"
    | "mixed"
    | "off_track"
    | "unreadable";
  suggestedNextStep: string | null;
  confidence: number;
};

interface Props {
  diagnosis: VisionDiagnosis;
  imageUrl?: string | null;
}

const VERDICT_META: Record<
  LineDiagnosis["verdict"],
  { label: string; className: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  correct: {
    label: "Correct",
    className: "border-emerald-300 bg-emerald-50 text-emerald-800",
    Icon: Check,
  },
  minor_slip: {
    label: "Slip",
    className: "border-amber-300 bg-amber-50 text-amber-800",
    Icon: AlertTriangle,
  },
  conceptual_error: {
    label: "Concept gap",
    className: "border-rose-300 bg-rose-50 text-rose-800",
    Icon: AlertTriangle,
  },
  missing_step: {
    label: "Step missing",
    className: "border-amber-300 bg-amber-50 text-amber-800",
    Icon: AlertTriangle,
  },
  unclear: {
    label: "Unclear",
    className: "border-zinc-300 bg-zinc-50 text-zinc-700",
    Icon: HelpCircle,
  },
};

const OVERALL_LABEL: Record<VisionDiagnosis["overallVerdict"], string> = {
  complete_correct: "Looks complete and correct",
  mostly_correct_minor: "Mostly there — minor slips",
  mixed: "Mixed — some lines need work",
  off_track: "Off track on key steps",
  unreadable: "Atlas couldn't read this clearly",
};

export function VisionDiagnosisCard({ diagnosis, imageUrl }: Props) {
  const lowConfidence = diagnosis.confidence < 0.5;
  return (
    <Card className="space-y-4 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Sparkles className="h-4 w-4 text-primary" />
            {OVERALL_LABEL[diagnosis.overallVerdict]}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant={lowConfidence ? "outline" : "secondary"}>
              Confidence {(diagnosis.confidence * 100).toFixed(0)}%
            </Badge>
            <span>{diagnosis.lineByLineDiagnosis.length} lines diagnosed</span>
          </div>
        </div>
        {imageUrl && (
          <a
            href={imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary underline"
          >
            View photo
          </a>
        )}
      </div>

      {lowConfidence && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Atlas wasn&apos;t very sure here. If this looks wrong, retake the
          photo with brighter lighting or describe what you tried in the chat.
        </p>
      )}

      <ul className="space-y-2">
        {diagnosis.lineByLineDiagnosis.map((line, i) => {
          const meta = VERDICT_META[line.verdict];
          const { Icon } = meta;
          return (
            <li
              key={i}
              className={[
                "rounded-md border px-3 py-2 text-sm",
                meta.className,
              ].join(" ")}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide opacity-80">
                    <Icon className="h-3 w-3" />
                    Line {line.lineRange} · {meta.label}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap font-mono text-xs">
                    {line.content}
                  </p>
                  {line.conceptNames.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {line.conceptNames.map((c) => (
                        <span
                          key={c}
                          className="rounded-full bg-background/60 px-2 py-0.5 text-[10px] font-medium"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {line.suggestion && (
                <p className="mt-2 border-t border-current/20 pt-2 text-xs">
                  <span className="font-medium">Try:</span> {line.suggestion}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {diagnosis.suggestedNextStep && (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Next step
          </div>
          <p className="mt-1">{diagnosis.suggestedNextStep}</p>
        </div>
      )}
    </Card>
  );
}
