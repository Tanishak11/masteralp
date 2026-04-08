"use client";

import { cn } from "@/lib/utils";
import { FileText, GraduationCap, Sparkles } from "lucide-react";

interface SourceBadgeProps {
  type: "student" | "professor" | "inferred" | "ai";
  title: string;
  detail?: string;
  className?: string;
}

const TYPE_CONFIG = {
  student: { icon: FileText, label: "Student Material", accent: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:border-sky-800" },
  professor: { icon: GraduationCap, label: "Professor Material", accent: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950 dark:text-violet-300 dark:border-violet-800" },
  inferred: { icon: Sparkles, label: "Inferred Structure", accent: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800" },
  ai: { icon: Sparkles, label: "AI Support", accent: "bg-zinc-50 text-zinc-600 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:border-zinc-700" },
};

export function SourceBadge({ type, title, detail, className }: SourceBadgeProps) {
  const config = TYPE_CONFIG[type];
  const Icon = config.icon;

  return (
    <span className={cn(
      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs",
      config.accent,
      className
    )}>
      <Icon className="h-3 w-3" />
      <span className="font-medium">{title}</span>
      {detail && <span className="opacity-70">· {detail}</span>}
    </span>
  );
}

interface MaterialSummaryProps {
  sources: { title: string; role: string }[];
  coverageLevel?: string;
  className?: string;
}

export function MaterialSummary({ sources, coverageLevel, className }: MaterialSummaryProps) {
  if (sources.length === 0) return null;

  const studentCount = sources.filter((s) => s.role === "student").length;
  const professorCount = sources.filter((s) => s.role === "professor").length;

  return (
    <div className={cn("flex flex-wrap items-center gap-2 text-xs text-muted-foreground", className)}>
      <FileText className="h-3.5 w-3.5" />
      <span>
        Built from {sources.length} material{sources.length !== 1 ? "s" : ""}
        {studentCount > 0 && professorCount > 0
          ? ` (${studentCount} yours, ${professorCount} professor)`
          : studentCount > 0
            ? " (your uploads)"
            : " (professor materials)"}
      </span>
      {coverageLevel && (
        <span className={cn(
          "rounded-full px-1.5 py-0.5 font-medium",
          coverageLevel === "HIGH"
            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
            : coverageLevel === "MEDIUM"
              ? "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
              : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
        )}>
          {coverageLevel.toLowerCase()} coverage
        </span>
      )}
    </div>
  );
}
