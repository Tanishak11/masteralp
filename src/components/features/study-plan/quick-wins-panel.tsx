"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Zap, BookOpen, Sparkles, ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface QuickWin {
  id: string;
  title: string;
  body: string;
  estimatedMinutes: number;
  kind: "drill" | "lesson" | "review";
  onClick: () => void;
}

const KIND_ICON: Record<QuickWin["kind"], LucideIcon> = {
  drill: Zap,
  lesson: Sparkles,
  review: BookOpen,
};

interface Props {
  wins: QuickWin[];
}

export function QuickWinsPanel({ wins }: Props) {
  if (wins.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-baseline justify-between">
          <CardTitle className="font-semibold">Got 5 minutes?</CardTitle>
          <span className="text-xs text-muted-foreground">Quick wins</span>
        </div>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1">
          {wins.slice(0, 3).map((w) => {
            const Icon = KIND_ICON[w.kind];
            return (
              <li key={w.id}>
                <button
                  type="button"
                  onClick={w.onClick}
                  className={cn(
                    "group w-full text-left rounded-lg -mx-2 px-2 py-2.5",
                    "flex items-center gap-3 transition-colors",
                    "hover:bg-muted/50 focus-visible:bg-muted/50",
                  )}
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted shrink-0 group-hover:bg-primary/10 transition-colors">
                    <Icon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{w.title}</p>
                    <p className="text-xs text-muted-foreground truncate">{w.body}</p>
                  </div>
                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {w.estimatedMinutes}m
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/40 group-hover:text-primary transition-colors" />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
