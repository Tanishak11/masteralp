"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertTriangle, HelpCircle, TrendingDown, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export interface PatternInsight {
  /** Stable id (e.g. weak area mission id or topic name) */
  id: string;
  /** Short pattern label, e.g. "Overconfidence on Limits" */
  title: string;
  /** Why this pattern matters — written in second person, plain English */
  body: string;
  /** Type drives icon + tone */
  kind: "misconception" | "shallow_knowledge" | "calibration" | "decline";
  /** What the student should do about it */
  actionLabel: string;
  /** Click target */
  onAction: () => void;
  /** Optional tag, e.g. course code */
  tag?: string;
}

const KIND_META: Record<PatternInsight["kind"], { icon: LucideIcon; tone: string }> = {
  misconception: { icon: AlertTriangle, tone: "text-destructive" },
  shallow_knowledge: { icon: HelpCircle, tone: "text-warning" },
  calibration: { icon: HelpCircle, tone: "text-info" },
  decline: { icon: TrendingDown, tone: "text-destructive" },
};

interface Props {
  insights: PatternInsight[];
}

export function PatternInsights({ insights }: Props) {
  if (insights.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">Why you might be struggling</CardTitle>
        <p className="text-xs text-muted-foreground">
          Patterns MasterAlp detected from your recent assessments and practice
        </p>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border -my-2">
          {insights.map((insight) => {
            const meta = KIND_META[insight.kind];
            const Icon = meta.icon;
            return (
              <li key={insight.id} className="py-4 first:pt-2 last:pb-2">
                <div className="flex gap-4">
                  <div className="shrink-0 pt-0.5">
                    <Icon className={cn("h-4 w-4", meta.tone)} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <h4 className="text-sm font-medium leading-snug">
                        {insight.title}
                      </h4>
                      {insight.tag && (
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          {insight.tag}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed mb-3">
                      {insight.body}
                    </p>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={insight.onAction}
                      className="h-8 px-2 -ml-2 text-primary hover:text-primary"
                    >
                      {insight.actionLabel}
                      <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
