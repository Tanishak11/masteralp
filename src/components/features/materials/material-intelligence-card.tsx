"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import Link from "next/link";
import {
  MoreVertical, Brain, Clock, BookOpen, Target, Sparkles, GraduationCap,
  Loader2, CheckCircle2, AlertCircle, Trash2, Pencil, RefreshCcw,
  BarChart3, Layers, Zap, EyeOff, Eye,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface MaterialIntelligenceCardProps {
  id: string;
  title: string;
  description?: string | null;
  materialType: string;
  mimeType: string;
  fileSize: number;
  difficulty?: string | null;
  estimatedStudyMins?: number | null;
  qualityScore?: number | null;
  moduleOrUnit?: string | null;
  chapterRef?: string | null;
  recommendedUses?: string[];
  processingStatus: string;
  analysisStatus?: string;
  createdAt: string;
  courseId?: string | null;
  owner?: { name: string; role: string } | null;
  insight?: {
    shortSummary: string;
    confidenceScore: number;
    difficultyLevel: string;
    contentCategory?: string | null;
    contentTags?: string[];
    studyPriority?: string | null;
    assessmentRelevance?: { examLikelihood: string } | null;
    estimatedStudyMins?: number | null;
    learningObjectives?: string[];
  } | null;
  topics?: { name: string; importance: string }[];
  concepts?: { name: string; category?: string | null }[];
  folder?: { name: string; color?: string | null } | null;
  _count?: { chunks: number; generatedContents: number };
  relevanceScore?: number;
  basePath?: string;
  readOnly?: boolean;
  compact?: boolean;
  /** Whether the professor has opted this material into student-side AI.
   *  Defaults to true. When false, the card shows a "Hidden from student AI"
   *  indicator and the menu offers a one-click toggle back on. */
  studentUse?: boolean;
  onRename?: (id: string) => void;
  onDelete?: (id: string) => void;
  onReprocess?: (id: string) => void;
  onToggleStudentUse?: (id: string, next: boolean) => void;
}

const TYPE_LABELS: Record<string, { label: string; color: string }> = {
  TEXTBOOK: { label: "Textbook", color: "bg-info/10 text-info dark:bg-blue-950/30 dark:text-blue-400" },
  SLIDES: { label: "Slides", color: "bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400" },
  NOTES: { label: "Notes", color: "bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400" },
  ARTICLE: { label: "Article", color: "bg-teal-50 text-teal-700 dark:bg-teal-950/30 dark:text-teal-400" },
  PRACTICE_SET: { label: "Practice", color: "bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400" },
  VIDEO: { label: "Video", color: "bg-pink-50 text-pink-700 dark:bg-pink-950/30 dark:text-pink-400" },
  OTHER: { label: "Resource", color: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" },
};

const DIFFICULTY_STYLES: Record<string, string> = {
  INTRODUCTORY: "bg-success/10 text-success dark:bg-emerald-950/30 dark:text-emerald-400",
  INTERMEDIATE: "bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400",
  ADVANCED: "bg-destructive/10 text-destructive dark:bg-red-950/30 dark:text-red-400",
  MIXED: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
};

const USE_LABELS: Record<string, string> = {
  PRE_EXAM_REVIEW: "Pre-exam review",
  REMEDIATION: "Remediation",
  LECTURE_COMPANION: "Lecture companion",
  DEEP_DIVE: "Deep dive",
  QUICK_REFERENCE: "Quick reference",
  PRACTICE: "Practice",
  FOUNDATIONAL: "Foundational",
  SUPPLEMENTARY: "Supplementary",
};

export function MaterialIntelligenceCard({
  id, title, description, materialType, fileSize, difficulty,
  estimatedStudyMins, qualityScore, moduleOrUnit, chapterRef,
  recommendedUses = [], processingStatus, analysisStatus,
  createdAt, owner, insight, topics = [], concepts = [],
  folder, _count, relevanceScore, basePath = "/professor/materials",
  readOnly, compact, studentUse = true,
  onRename, onDelete, onReprocess, onToggleStudentUse,
}: MaterialIntelligenceCardProps) {
  const isReady = processingStatus === "READY";
  const isFailed = processingStatus === "FAILED";
  const isProcessing = processingStatus === "PROCESSING" || processingStatus === "PENDING";
  const isAnalyzed = analysisStatus === "COMPLETED" && insight != null;
  const isAnalyzing = analysisStatus === "ANALYZING";
  const typeInfo = TYPE_LABELS[materialType] ?? TYPE_LABELS.OTHER;
  const diffStyle = difficulty ? DIFFICULTY_STYLES[difficulty] ?? DIFFICULTY_STYLES.MIXED : null;
  const examRelevance = insight?.assessmentRelevance?.examLikelihood;

  if (compact) {
    return (
      <Link href={`${basePath}/${id}`} className="block">
        <div className="group flex items-center gap-3 rounded-lg border bg-background p-3 transition-all hover:shadow-sm hover:border-border/80">
          <Badge variant="secondary" className={cn("text-[10px] shrink-0", typeInfo.color)}>
            {typeInfo.label}
          </Badge>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-medium truncate">{title}</h3>
            {insight?.shortSummary && (
              <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{insight.shortSummary}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {difficulty && diffStyle && (
              <Badge variant="secondary" className={cn("text-[10px]", diffStyle)}>
                {difficulty.charAt(0) + difficulty.slice(1).toLowerCase()}
              </Badge>
            )}
            {estimatedStudyMins && (
              <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <Clock className="h-3 w-3" />{estimatedStudyMins}m
              </span>
            )}
          </div>
        </div>
      </Link>
    );
  }

  return (
    <div className="group relative flex items-start gap-4 rounded-xl border bg-background p-4 transition-all hover:shadow-sm hover:border-border/80">
      <Link href={`${basePath}/${id}`} className="absolute inset-0 z-0" />

      {/* Type badge column */}
      <div className="flex flex-col items-center gap-2 shrink-0 pt-0.5">
        <Badge variant="secondary" className={cn("text-[10px] font-semibold px-2", typeInfo.color)}>
          {typeInfo.label}
        </Badge>
        {difficulty && diffStyle && (
          <Badge variant="secondary" className={cn("text-[9px] px-1.5", diffStyle)}>
            {difficulty === "INTRODUCTORY" ? "Intro" : difficulty === "INTERMEDIATE" ? "Inter" : difficulty === "ADVANCED" ? "Adv" : "Mix"}
          </Badge>
        )}
      </div>

      {/* Content column */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-sm font-medium truncate max-w-[60%]">{title}</h3>
          <StatusBadge status={processingStatus} />
          {isAnalyzed && (
            <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-violet-700 bg-violet-50 dark:text-violet-400 dark:bg-violet-950/30">
              <Brain className="h-3 w-3" /> Analyzed
            </Badge>
          )}
          {isAnalyzing && (
            <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-violet-600 bg-violet-50 dark:text-violet-400 dark:bg-violet-950/30">
              <Loader2 className="h-3 w-3 animate-spin" /> Analyzing
            </Badge>
          )}
          {examRelevance === "HIGH" && (
            <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-rose-700 bg-rose-50 dark:text-rose-400 dark:bg-rose-950/30">
              <Target className="h-3 w-3" /> High exam relevance
            </Badge>
          )}
          {relevanceScore != null && relevanceScore > 0 && (
            <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-info bg-info/10 dark:text-blue-400 dark:bg-blue-950/30">
              <Zap className="h-3 w-3" /> Relevant
            </Badge>
          )}
          {!studentUse && (
            <Badge
              variant="secondary"
              className="gap-1 text-[10px] font-normal text-muted-foreground bg-muted"
              title="This material is excluded from the student tutor, study plans, and micro-lessons."
            >
              <EyeOff className="h-3 w-3" /> Hidden from student AI
            </Badge>
          )}
        </div>

        {/* Summary */}
        {(description || insight?.shortSummary) && (
          <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
            {insight?.shortSummary ?? description}
          </p>
        )}

        {/* Metadata row */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {estimatedStudyMins && (
            <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{estimatedStudyMins} min study</span>
          )}
          {moduleOrUnit && (
            <span className="flex items-center gap-1"><Layers className="h-3 w-3" />{moduleOrUnit}</span>
          )}
          {chapterRef && <span>{chapterRef}</span>}
          <span>{formatSize(fileSize)}</span>
          {_count?.generatedContents ? (
            <span className="flex items-center gap-1 text-primary"><Sparkles className="h-3 w-3" />Used {_count.generatedContents}×</span>
          ) : null}
          <span>{new Date(createdAt).toLocaleDateString()}</span>
        </div>

        {/* Topics */}
        {topics.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <BookOpen className="h-3 w-3 text-muted-foreground shrink-0" />
            {topics.slice(0, 5).map((t) => (
              <span
                key={t.name}
                className={cn(
                  "inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium",
                  t.importance === "HIGH"
                    ? "bg-primary/10 text-primary"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                )}
              >
                {t.name}
              </span>
            ))}
            {topics.length > 5 && (
              <span className="text-[10px] text-muted-foreground">+{topics.length - 5}</span>
            )}
          </div>
        )}

        {/* Recommended uses */}
        {recommendedUses.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <BarChart3 className="h-3 w-3 text-muted-foreground shrink-0" />
            {recommendedUses.slice(0, 3).map((use) => (
              <span key={use} className="inline-flex items-center rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700 dark:bg-indigo-950/30 dark:text-indigo-400">
                {USE_LABELS[use] ?? use}
              </span>
            ))}
          </div>
        )}

        {/* Folder + owner */}
        <div className="mt-1.5 flex items-center gap-3">
          {folder && (
            <div className="flex items-center gap-1">
              <div className="h-2 w-2 rounded-full" style={{ backgroundColor: folder.color ?? "#a1a1aa" }} />
              <span className="text-[11px] text-muted-foreground">{folder.name}</span>
            </div>
          )}
          {owner && owner.role === "PROFESSOR" && (
            <div className="flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400">
              <GraduationCap className="h-3 w-3" />
              <span>{owner.name}</span>
            </div>
          )}
          {qualityScore != null && (
            <QualityIndicator score={qualityScore} />
          )}
        </div>
      </div>

      {/* Actions */}
      {!readOnly && (
        <DropdownMenu>
          <DropdownMenuTrigger className="relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground opacity-0 group-hover:opacity-100 transition-opacity">
            <MoreVertical className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => onRename?.(id)}>
              <Pencil className="mr-2 h-4 w-4" />Rename
            </DropdownMenuItem>
            {(isFailed || isReady) && (
              <DropdownMenuItem onClick={() => onReprocess?.(id)}>
                <RefreshCcw className="mr-2 h-4 w-4" />Reprocess
              </DropdownMenuItem>
            )}
            {onToggleStudentUse && (
              <DropdownMenuItem onClick={() => onToggleStudentUse(id, !studentUse)}>
                {studentUse ? (
                  <><EyeOff className="mr-2 h-4 w-4" />Hide from student AI</>
                ) : (
                  <><Eye className="mr-2 h-4 w-4" />Allow in student AI</>
                )}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onDelete?.(id)} className="text-destructive focus:text-destructive">
              <Trash2 className="mr-2 h-4 w-4" />Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

function QualityIndicator({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 60 ? "emerald" : pct >= 30 ? "amber" : "zinc";
  const colorClasses: Record<string, string> = {
    emerald: "bg-success/10 text-success dark:bg-emerald-950/30 dark:text-emerald-400",
    amber: "bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400",
    zinc: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium", colorClasses[color])}>
      {pct}% quality
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case "READY":
      return (
        <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-success bg-success/10 dark:text-emerald-400 dark:bg-emerald-950/30">
          <CheckCircle2 className="h-3 w-3" /> Ready
        </Badge>
      );
    case "PROCESSING":
      return (
        <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-warning bg-warning/10 dark:text-amber-400 dark:bg-amber-950/30">
          <Loader2 className="h-3 w-3 animate-spin" /> Processing
        </Badge>
      );
    case "PENDING":
      return (
        <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-zinc-600 bg-zinc-100 dark:text-zinc-400 dark:bg-zinc-800">
          <Clock className="h-3 w-3" /> Queued
        </Badge>
      );
    case "FAILED":
      return (
        <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-destructive bg-destructive/10 dark:text-red-400 dark:bg-red-950/30">
          <AlertCircle className="h-3 w-3" /> Failed
        </Badge>
      );
    default:
      return null;
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
