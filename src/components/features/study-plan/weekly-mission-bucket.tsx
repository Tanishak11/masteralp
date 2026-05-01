"use client";

import Link from "next/link";
import { ArrowRight, Clock, Flame, Target , type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { SmartMission } from "@/lib/services/study-plan-intelligence";

// ───────────────────────────────────────────────────────────────────────────
//  WeeklyMissionBucket
//
//  Shared layout for the three weekly-framed sections of the Mastery Path:
//    - OnDeckThisWeek   (anchor-colored, most prominent)
//    - CatchingUp       (warning-toned)
//    - LookingAhead     (muted preview)
//
//  Renders a section header + optional hero (top mission shown big) + list
//  of remaining missions as compact rows. All items call into the same
//  `onStartMission` handler the parent page uses for the classic layout —
//  no session-engine changes needed.
// ───────────────────────────────────────────────────────────────────────────

type BucketTone = "onDeck" | "catchingUp" | "lookingAhead";

export interface WeeklyMissionBucketProps {
  tone: BucketTone;
  title: string;
  subtitle?: string | null;
  emptyState?: string;
  missions: SmartMission[];
  /** Extra label rendered under each mission (e.g. "From Week 2"). Keyed
   *  by mission.id. */
  missionBadges?: Record<string, string>;
  onStartMission: (mission: SmartMission) => void;
  isStarting: boolean;
  /** Default collapsed state for the secondary list (items 2+). */
  defaultOpen?: boolean;
  id?: string;
}

const TONE_STYLES: Record<BucketTone, { ring: string; accent: string; icon: LucideIcon; iconBg: string; badge: string }> = {
  onDeck: {
    ring: "border-2 border-primary/40 bg-gradient-to-br from-primary/[0.06] to-background",
    accent: "text-primary",
    icon: Flame,
    iconBg: "bg-primary/10 text-primary",
    badge: "bg-primary/15 text-primary",
  },
  catchingUp: {
    ring: "border border-warning/40 bg-warning/[0.04]",
    accent: "text-warning",
    icon: Target,
    iconBg: "bg-warning/10 text-warning",
    badge: "bg-warning/15 text-warning",
  },
  lookingAhead: {
    ring: "border border-muted-foreground/20 bg-muted/30",
    accent: "text-muted-foreground",
    icon: Clock,
    iconBg: "bg-muted/60 text-muted-foreground",
    badge: "bg-muted text-muted-foreground",
  },
};

export function WeeklyMissionBucket({
  tone,
  title,
  subtitle,
  emptyState,
  missions,
  missionBadges,
  onStartMission,
  isStarting,
  id,
}: WeeklyMissionBucketProps) {
  const style = TONE_STYLES[tone];
  const IconComp = style.icon;
  const hero = missions[0];
  const rest = missions.slice(1, 5);

  return (
    <section id={id} className={cn("rounded-xl p-5 shadow-sm", style.ring)}>
      <div className="flex items-start gap-2">
        <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", style.iconBg)}>
          <IconComp className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className={cn("text-sm font-bold uppercase tracking-wider leading-tight", style.accent)}>
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>

      {missions.length === 0 && emptyState && (
        <p className="mt-4 rounded-lg border border-dashed border-muted-foreground/30 bg-background p-4 text-center text-xs text-muted-foreground">
          {emptyState}
        </p>
      )}

      {hero && (
        <div className="mt-4 rounded-lg border-2 border-border bg-background p-4 transition-shadow hover:shadow-md">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {tone === "onDeck" && (
                  <Badge variant="secondary" className={cn("h-5 px-1.5 text-[10px] uppercase", style.badge)}>
                    {hero.urgency}
                  </Badge>
                )}
                {missionBadges?.[hero.id] && (
                  <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                    {missionBadges[hero.id]}
                  </Badge>
                )}
                <p className="text-sm font-semibold">{hero.title}</p>
              </div>
              {hero.whyShown && (
                <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                  {hero.whyShown}
                </p>
              )}
              <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
                {typeof hero.estimatedMinutes === "number" && (
                  <span className="inline-flex items-center gap-0.5">
                    <Clock className="h-3 w-3" />
                    {hero.estimatedMinutes}m
                  </span>
                )}
                {typeof hero.masteryScore === "number" && (
                  <span>
                    mastery: {Math.round(hero.masteryScore)}%
                  </span>
                )}
              </div>
            </div>
            <Button
              size="sm"
              variant={tone === "onDeck" ? "default" : "outline"}
              disabled={isStarting}
              onClick={() => onStartMission(hero)}
            >
              {tone === "onDeck" ? "Continue" : tone === "catchingUp" ? "Practice" : "Preview"}
              <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {rest.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {rest.map((m, i) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => onStartMission(m)}
                disabled={isStarting}
                className="group flex w-full items-start gap-3 rounded-lg border bg-background p-2.5 text-left transition-all hover:border-primary/50 hover:shadow-sm"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
                  {i + 2}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-medium">{m.title}</span>
                    {missionBadges?.[m.id] && (
                      <Badge variant="outline" className="h-4 px-1 text-[9px] font-normal">
                        {missionBadges[m.id]}
                      </Badge>
                    )}
                  </span>
                  {typeof m.estimatedMinutes === "number" && (
                    <span className="mt-0.5 text-[10px] text-muted-foreground">
                      {m.estimatedMinutes}m
                    </span>
                  )}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {missions.length > 5 && (
        <p className="mt-2 text-right text-[11px] text-muted-foreground">
          +{missions.length - 5} more
        </p>
      )}
    </section>
  );
}

/** Quick preview chip list used by LookingAhead when there are no
 *  next-week missions yet but we still want to show what's coming. */
export function PreviewConceptsList({ concepts }: { concepts: string[] }) {
  if (concepts.length === 0) return null;
  return (
    <div className="mt-4">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/70">
        Coming up next week
      </p>
      <div className="flex flex-wrap gap-1.5">
        {concepts.map((c) => (
          <Badge key={c} variant="outline" className="h-6 text-[11px] font-normal">
            {c}
          </Badge>
        ))}
      </div>
    </div>
  );
}

/** Helper that dresses a lesson-attribution tag for a mission. Used by
 *  the CatchingUp bucket to render "From Week N" badges. */
export function buildWeekBadges(
  partition: Record<string, string[]>,
  currentWeekNumber: number | null,
  ribbonTitles: Record<number, string | null>
): Record<string, string> {
  // Only build for catchingUp since that's where provenance matters.
  // Future enhancement: thread mission→source week info from a richer
  // partition schema. For now, label simply as "Earlier weeks".
  const out: Record<string, string> = {};
  for (const id of partition.catchingUp ?? []) {
    out[id] = "Earlier weeks";
  }
  for (const id of partition.lookingAhead ?? []) {
    out[id] = `Preview · Week ${(currentWeekNumber ?? 0) + 1}`;
  }
  // ribbonTitles reserved for future (exact-source-week labels)
  void ribbonTitles;
  return out;
}
