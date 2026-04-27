"use client";

import type { JourneyViewModel } from "@/lib/services/path-view-model";

import { BestNextActionCard } from "./BestNextActionCard";
import { ExamReadinessCard } from "./ExamReadinessCard";
import { HighROICard } from "./HighROICard";
import { MemoryInsightCard } from "./MemoryInsightCard";
import { UpcomingDeadlineCard } from "./UpcomingDeadlineCard";
import { UpNextRailCard } from "./UpNextRailCard";
import { WeaknessCard } from "./WeaknessCard";

interface Props {
  vm: JourneyViewModel;
  courseId: string;
  /// Hook for the WhyThisSheet (P4). Wired up later.
  onWhy?: () => void;
}

/**
 * AI Coach right rail. Renders up to seven cards summarizing the agent's
 * reasoning + the student's state. Each card has its own null-guard so the
 * rail degrades gracefully when a data source is missing (no syllabus dates,
 * no memory entries, etc.).
 *
 * Order is intentional: action first (CTA), readiness next (motivation), then
 * the secondary signals (weakness, ROI, deadline, up-next, memory).
 */
export function CoachRail({ vm, courseId, onWhy }: Props) {
  const { coach, todayAction, upNext } = vm;

  return (
    <aside
      aria-label="AI Coach"
      className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      <BestNextActionCard action={todayAction} courseId={courseId} onWhy={onWhy} />
      <ExamReadinessCard examReadiness={coach.examReadiness} />
      {coach.weakness && <WeaknessCard weakness={coach.weakness} />}
      {coach.highROI && <HighROICard highROI={coach.highROI} />}
      {coach.deadline && <UpcomingDeadlineCard deadline={coach.deadline} />}
      <UpNextRailCard items={upNext} />
      {coach.memoryInsight && <MemoryInsightCard memory={coach.memoryInsight} courseId={courseId} />}
    </aside>
  );
}
