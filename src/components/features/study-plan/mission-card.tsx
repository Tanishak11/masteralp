"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Zap, BookOpen, Target, Loader2, Play, Sparkles } from "lucide-react";
import { PracticeModal } from "./practice-modal";
import { ExplainDialog } from "./explain-dialog";

interface MissionItem {
  id: string;
  type: string;
  title: string;
  isCompleted: boolean;
}

interface MissionCardProps {
  id: string;
  type: string;
  title: string;
  description?: string | null;
  status: string;
  items: MissionItem[];
  conceptName?: string;
  onItemComplete: (itemId: string) => Promise<void>;
}

const TYPE_CONFIG: Record<string, { icon: typeof Zap; label: string; accent: string }> = {
  MISCONCEPTION_CORRECTION: {
    icon: Zap,
    label: "Priority",
    accent: "text-red-600 bg-red-50 border-red-200",
  },
  PRACTICE_DRILL: {
    icon: BookOpen,
    label: "Practice",
    accent: "text-blue-600 bg-blue-50 border-blue-200",
  },
  GAP_FILL: {
    icon: Target,
    label: "Learn",
    accent: "text-amber-600 bg-amber-50 border-amber-200",
  },
  REVIEW: {
    icon: BookOpen,
    label: "Review",
    accent: "text-zinc-600 bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700",
  },
  REASSESSMENT: {
    icon: Target,
    label: "Reassess",
    accent: "text-emerald-600 bg-emerald-50 border-emerald-200",
  },
  TEACHER_ASSIGNED: {
    icon: BookOpen,
    label: "Assigned",
    accent: "text-purple-600 bg-purple-50 border-purple-200",
  },
};

export function MissionCard({
  type,
  title,
  description,
  status,
  items,
  conceptName,
  onItemComplete,
}: MissionCardProps) {
  const [loadingItem, setLoadingItem] = useState<string | null>(null);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [explainOpen, setExplainOpen] = useState(false);
  const config = TYPE_CONFIG[type] ?? TYPE_CONFIG.REVIEW;
  const Icon = config.icon;
  const isCompleted = status === "COMPLETED";
  const completedCount = items.filter((i) => i.isCompleted).length;

  async function handleCheck(itemId: string) {
    setLoadingItem(itemId);
    try {
      await onItemComplete(itemId);
    } finally {
      setLoadingItem(null);
    }
  }

  return (
    <Card className={cn("transition-colors", isCompleted && "opacity-60")}>
      <CardContent className="py-5">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
              config.accent
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="font-medium leading-snug">{title}</h3>
              <Badge variant="outline" className="text-xs font-normal">
                {config.label}
              </Badge>
              {isCompleted && (
                <Badge variant="secondary" className="text-xs">
                  Done
                </Badge>
              )}
            </div>
            {description && (
              <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
                {description}
              </p>
            )}
            <div className="mt-3 space-y-2">
              {items.map((item) => (
                <label
                  key={item.id}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors",
                    !item.isCompleted && !isCompleted
                      ? "cursor-pointer hover:bg-muted/40"
                      : ""
                  )}
                >
                  {loadingItem === item.id ? (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  ) : (
                    <Checkbox
                      checked={item.isCompleted}
                      disabled={item.isCompleted || isCompleted}
                      onCheckedChange={() => handleCheck(item.id)}
                    />
                  )}
                  <span
                    className={cn(
                      item.isCompleted && "text-muted-foreground line-through"
                    )}
                  >
                    {item.title}
                  </span>
                </label>
              ))}
            </div>
            {!isCompleted && items.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {completedCount}/{items.length} steps complete
              </p>
            )}
            {!isCompleted && conceptName && (
              <div className="mt-3 flex gap-2">
                {(type === "PRACTICE_DRILL" || type === "MISCONCEPTION_CORRECTION") && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPracticeOpen(true)}
                  >
                    <Play className="mr-1.5 h-3.5 w-3.5" />
                    Practice now
                  </Button>
                )}
                {(type === "GAP_FILL" || type === "REVIEW" || type === "MISCONCEPTION_CORRECTION") && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setExplainOpen(true)}
                  >
                    <Sparkles className="mr-1.5 h-3.5 w-3.5 text-amber-500" />
                    Explain
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </CardContent>
      {conceptName && (
        <>
          <PracticeModal
            conceptName={conceptName}
            open={practiceOpen}
            onOpenChange={setPracticeOpen}
            onCompleted={() => {
              const firstIncomplete = items.find((i) => !i.isCompleted);
              if (firstIncomplete) {
                onItemComplete(firstIncomplete.id);
              }
            }}
          />
          <ExplainDialog
            conceptName={conceptName}
            open={explainOpen}
            onOpenChange={setExplainOpen}
          />
        </>
      )}
    </Card>
  );
}
