"use client";

import { MoreVertical, Loader2, CheckCircle2, AlertCircle, Clock, Trash2, Pencil, FolderInput, RefreshCcw, Sparkles, GraduationCap, Brain } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import Link from "next/link";

interface MaterialCardProps {
  id: string;
  title: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  processingStatus: string;
  analysisStatus?: string;
  wordCount?: number | null;
  pageCount?: number | null;
  tags?: string[] | null;
  createdAt: string;
  folder?: { name: string; color?: string | null } | null;
  insight?: {
    shortSummary: string;
    confidenceScore: number;
    difficultyLevel: string;
    contentCategory?: string | null;
    contentTags?: string[] | null;
  } | null;
  _count?: { chunks: number; generatedContents: number; materialTopics?: number; materialConcepts?: number };
  basePath?: string;
  ownerLabel?: string;
  readOnly?: boolean;
  onRename?: (id: string) => void;
  onDelete?: (id: string) => void;
  onMove?: (id: string) => void;
  onReprocess?: (id: string) => void;
}

const FILE_ICONS: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "text/plain": "TXT",
  "text/markdown": "MD",
};

export function MaterialCard({
  id,
  title,
  mimeType,
  fileSize,
  processingStatus,
  analysisStatus,
  wordCount,
  pageCount,
  tags,
  createdAt,
  folder,
  insight,
  _count,
  basePath = "/student/materials",
  ownerLabel,
  readOnly,
  onRename,
  onDelete,
  onMove,
  onReprocess,
}: MaterialCardProps) {
  const fileType = FILE_ICONS[mimeType] ?? "FILE";
  const isReady = processingStatus === "READY";
  const isFailed = processingStatus === "FAILED";
  const isProcessing = processingStatus === "PROCESSING" || processingStatus === "PENDING";
  const isAnalyzed = analysisStatus === "COMPLETED" && insight != null;
  const isAnalyzing = analysisStatus === "ANALYZING";
  const topicCount = _count?.materialTopics ?? 0;
  const conceptCount = _count?.materialConcepts ?? 0;
  const displayTags: string[] = (insight?.contentTags ?? tags ?? []).filter(Boolean);

  return (
    <div className="group relative flex items-start gap-4 rounded-xl border bg-background p-4 transition-all hover:shadow-sm hover:border-border/80">
      <Link href={`${basePath}/${id}`} className="absolute inset-0 z-0" />

      <div
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xs font-bold tracking-wide",
          isReady && "bg-success/10 text-success dark:bg-emerald-950/30 dark:text-emerald-400",
          isFailed && "bg-destructive/10 text-destructive dark:bg-red-950/30 dark:text-red-400",
          isProcessing && "bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400"
        )}
      >
        {fileType}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-medium truncate">{title}</h3>
          <StatusBadge status={processingStatus} />
          {isAnalyzed && (
            <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-violet-700 bg-violet-50 dark:text-violet-400 dark:bg-violet-950/30">
              <Brain className="h-3 w-3" /> AI Analyzed
            </Badge>
          )}
          {isAnalyzing && (
            <Badge variant="secondary" className="gap-1 text-[10px] font-normal text-violet-600 bg-violet-50 dark:text-violet-400 dark:bg-violet-950/30">
              <Loader2 className="h-3 w-3 animate-spin" /> Analyzing
            </Badge>
          )}
        </div>

        {isAnalyzed && insight && (
          <p className="mt-1 text-xs text-muted-foreground line-clamp-1">
            {insight.shortSummary}
          </p>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{formatSize(fileSize)}</span>
          {pageCount && <span>{pageCount} pages</span>}
          {wordCount && <span>{wordCount.toLocaleString()} words</span>}
          {topicCount > 0 && <span>{topicCount} topics</span>}
          {conceptCount > 0 && <span>{conceptCount} concepts</span>}
          {_count?.chunks ? <span>{_count.chunks} chunks</span> : null}
          <span>{new Date(createdAt).toLocaleDateString()}</span>
        </div>

        {isAnalyzed && insight && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <ConfidenceIndicator score={insight.confidenceScore} />
            <Badge variant="outline" className="text-[10px]">{insight.difficultyLevel}</Badge>
            {insight.contentCategory && (
              <Badge variant="secondary" className="text-[10px] font-normal text-info bg-info/10 dark:text-blue-400 dark:bg-blue-950/30">
                {insight.contentCategory}
              </Badge>
            )}
          </div>
        )}

        {displayTags.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {displayTags.slice(0, 5).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
              >
                {tag}
              </span>
            ))}
            {displayTags.length > 5 && (
              <span className="text-[10px] text-muted-foreground">
                +{displayTags.length - 5} more
              </span>
            )}
          </div>
        )}

        {folder && (
          <div className="mt-1.5 flex items-center gap-1">
            <div
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: folder.color ?? "#a1a1aa" }}
            />
            <span className="text-xs text-muted-foreground">{folder.name}</span>
          </div>
        )}

        {ownerLabel && (
          <div className="mt-1.5 flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400">
            <GraduationCap className="h-3 w-3" />
            <span>{ownerLabel}</span>
          </div>
        )}

        {_count?.generatedContents ? (
          <div className="mt-1.5 flex items-center gap-1 text-xs text-primary">
            <Sparkles className="h-3 w-3" />
            <span>Used in {_count.generatedContents} generated item{_count.generatedContents !== 1 ? "s" : ""}</span>
          </div>
        ) : null}
      </div>

      {!readOnly && <DropdownMenu>
        <DropdownMenuTrigger
          className="relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <MoreVertical className="h-4 w-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => onRename?.(id)}>
            <Pencil className="mr-2 h-4 w-4" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onMove?.(id)}>
            <FolderInput className="mr-2 h-4 w-4" />
            Move to folder
          </DropdownMenuItem>
          {(isFailed || isReady) && (
            <DropdownMenuItem onClick={() => onReprocess?.(id)}>
              <RefreshCcw className="mr-2 h-4 w-4" />
              Reprocess
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => onDelete?.(id)}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>
  );
}

function ConfidenceIndicator({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 70 ? "emerald" : pct >= 40 ? "amber" : "red";
  const colorClasses: Record<string, string> = {
    emerald: "bg-success/10 text-success dark:bg-emerald-950/30 dark:text-emerald-400",
    amber: "bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400",
    red: "bg-destructive/10 text-destructive dark:bg-red-950/30 dark:text-red-400",
  };

  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium", colorClasses[color])}>
      {pct}% confidence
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
