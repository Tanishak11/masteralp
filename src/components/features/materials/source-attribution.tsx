"use client";

import { FileText, ChevronDown, Shield, AlertTriangle, CheckCircle2, GraduationCap, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useState } from "react";

export interface SourceInfo {
  name: string;
  role?: "professor" | "student";
}

interface SourceAttributionProps {
  sourceCount: number;
  sourceNames: string[];
  sources?: SourceInfo[];
  coverageLevel?: "HIGH" | "MEDIUM" | "LOW" | string;
  confidenceLevel?: "HIGH" | "MEDIUM" | "LOW" | string;
  completenessNotes?: string;
  warnings?: string[];
  compact?: boolean;
}

export function SourceAttribution({
  sourceCount,
  sourceNames,
  sources,
  coverageLevel,
  confidenceLevel,
  completenessNotes,
  warnings,
  compact,
}: SourceAttributionProps) {
  const [expanded, setExpanded] = useState(false);

  const profCount = sources?.filter((s) => s.role === "professor").length ?? 0;
  const studentCount = sources?.filter((s) => s.role === "student").length ?? 0;
  const hasMixedSources = profCount > 0 && studentCount > 0;

  const summaryText = sources && sources.length > 0
    ? hasMixedSources
      ? `Built from ${profCount} professor material${profCount !== 1 ? "s" : ""} and ${studentCount} student material${studentCount !== 1 ? "s" : ""}`
      : profCount > 0
        ? `Built from ${profCount} professor-provided material${profCount !== 1 ? "s" : ""}`
        : `Built from ${sourceCount} material${sourceCount !== 1 ? "s" : ""}`
    : `Built from ${sourceCount} material${sourceCount !== 1 ? "s" : ""}`;

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Shield className="h-3.5 w-3.5 text-primary" />
        <span>{summaryText}</span>
        {coverageLevel && <CoverageBadge level={coverageLevel} />}
        {confidenceLevel && <ConfidenceBadge level={confidenceLevel} />}
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-muted/20 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-3 w-full text-left px-4 py-3 hover:bg-muted/30 transition-colors"
      >
        <Shield className="h-4 w-4 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">{summaryText}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {sourceNames.slice(0, 3).join(", ")}
            {sourceNames.length > 3 && ` +${sourceNames.length - 3} more`}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {coverageLevel && <CoverageBadge level={coverageLevel} />}
          {confidenceLevel && <ConfidenceBadge level={confidenceLevel} />}
          <ChevronDown
            className={cn(
              "h-4 w-4 text-muted-foreground transition-transform",
              expanded && "rotate-180"
            )}
          />
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t space-y-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1.5">Source Materials</p>
            <div className="space-y-1">
              {(sources && sources.length > 0 ? sources : sourceNames.map((n): SourceInfo => ({ name: n }))).map((s) => (
                  <div key={s.name} className="flex items-center gap-2 text-sm">
                    {s.role === "professor" ? (
                      <GraduationCap className="h-3.5 w-3.5 text-indigo-500" />
                    ) : s.role === "student" ? (
                      <User className="h-3.5 w-3.5 text-muted-foreground" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                    <span>{s.name}</span>
                    {s.role && (
                      <Badge variant="secondary" className="text-[9px] font-normal capitalize">
                        {s.role}
                      </Badge>
                    )}
                  </div>
              ))}
            </div>
          </div>

          {completenessNotes && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Coverage Notes</p>
              <p className="text-sm">{completenessNotes}</p>
            </div>
          )}

          {warnings && warnings.length > 0 && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Notices</p>
              {warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  {w}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CoverageBadge({ level }: { level: string }) {
  const config: Record<string, { label: string; className: string }> = {
    HIGH: {
      label: "Coverage: High",
      className: "text-emerald-700 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/30",
    },
    MEDIUM: {
      label: "Coverage: Medium",
      className: "text-amber-700 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/30",
    },
    LOW: {
      label: "Coverage: Low",
      className: "text-red-700 bg-red-50 dark:text-red-400 dark:bg-red-950/30",
    },
  };

  const c = config[level] ?? config.MEDIUM;
  return (
    <Badge variant="secondary" className={cn("text-[10px] font-normal gap-1", c.className)}>
      {level === "HIGH" ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
      {c.label}
    </Badge>
  );
}

function ConfidenceBadge({ level }: { level: string }) {
  const config: Record<string, { label: string; className: string }> = {
    HIGH: {
      label: "Confidence: High",
      className: "text-emerald-700 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/30",
    },
    MEDIUM: {
      label: "Confidence: Medium",
      className: "text-amber-700 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/30",
    },
    LOW: {
      label: "Confidence: Low",
      className: "text-red-700 bg-red-50 dark:text-red-400 dark:bg-red-950/30",
    },
  };

  const c = config[level] ?? config.MEDIUM;
  return (
    <Badge variant="secondary" className={cn("text-[10px] font-normal", c.className)}>
      {c.label}
    </Badge>
  );
}
