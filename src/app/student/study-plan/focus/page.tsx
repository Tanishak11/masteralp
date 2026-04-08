"use client";

import { useState, useRef, useCallback, useId, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { WeakAreaList } from "@/components/features/study-plan/weak-area-list";
import { TopicCard } from "@/components/features/study-plan/topic-card";
import { CollapsibleSection } from "@/components/features/study-plan/collapsible-section";
import { PlanOverview } from "@/components/features/study-plan/plan-overview";
import { ReadinessBadge } from "@/components/features/study-plan/readiness-indicator";
import { MicroLessonGenerateButton } from "@/components/features/study-plan/micro-lesson-card";
import { useStudyPlan } from "@/hooks/use-study-plan";
import type { SmartMission } from "@/lib/services/study-plan-intelligence";
import { toast } from "sonner";
import {
  AlertCircle,
  Target,
  Sparkles,
  Zap,
  Layers,
  Filter,
  ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

export default function StudyPlanFocusPage() {
  const { data: smartView, isLoading, refresh } = useStudyPlan();
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");
  const [courseFilter, setCourseFilter] = useState<string | null>(null);
  const missionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (highlightId && missionRefs.current[highlightId]) {
      setTimeout(() => {
        missionRefs.current[highlightId]?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 200);
    }
  }, [highlightId]);

  const handleItemComplete = useCallback(async (missionId: string, itemId: string) => {
    const res = await fetch(`/api/student/missions/${missionId}/items/${itemId}`, { method: "PATCH" });
    if (res.ok) {
      toast.success("Step completed!");
      refresh();
    } else {
      toast.error("Failed to complete step");
    }
  }, [refresh]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    );
  }

  if (!smartView || smartView.plans.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-16">
          <Target className="h-10 w-10 text-muted-foreground/40 mb-3" />
          <h3 className="text-base font-semibold">No focus areas yet</h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-md text-center">
            Complete an assessment to discover your weak areas and get personalized focus recommendations.
          </p>
        </CardContent>
      </Card>
    );
  }

  const { weakAreas, plans } = smartView;
  const filteredPlans = courseFilter ? plans.filter(p => p.course.id === courseFilter) : plans;
  const filteredAreas = courseFilter ? weakAreas.filter(a => a.courseId === courseFilter) : weakAreas;

  const criticalCount = filteredAreas.filter(a => a.urgency === "critical").length;
  const importantCount = filteredAreas.filter(a => a.urgency === "important").length;
  const recommendedCount = filteredAreas.filter(a => a.urgency === "recommended").length;

  return (
    <div className="space-y-6">
      {/* Priority summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <PriorityCard label="Critical" count={criticalCount} color="red" description="Misconceptions & deep gaps" />
        <PriorityCard label="Important" count={importantCount} color="amber" description="Knowledge gaps to fill" />
        <PriorityCard label="Strengthen" count={recommendedCount} color="blue" description="Reinforce & practice" />
      </div>

      {/* Course filter */}
      {plans.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <button
            onClick={() => setCourseFilter(null)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap",
              !courseFilter ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
            )}
          >
            All courses
          </button>
          {plans.map(p => (
            <button
              key={p.course.id}
              onClick={() => setCourseFilter(courseFilter === p.course.id ? null : p.course.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap",
                courseFilter === p.course.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
              )}
            >
              {p.course.code}
            </button>
          ))}
        </div>
      )}

      {/* Weak areas overview */}
      {filteredAreas.length > 0 && (
        <CollapsibleSection
          title="Areas That Need Attention"
          icon={<AlertCircle className="h-4 w-4 text-amber-500" />}
          count={filteredAreas.length}
          defaultOpen
        >
          <WeakAreaList areas={filteredAreas} onAreaClick={() => {}} hideHeader />
        </CollapsibleSection>
      )}

      {/* Per-course mission breakdown */}
      {filteredPlans.map((plan) => {
        const incompleteMissions = plan.missions.filter(m => m.status !== "COMPLETED");
        const completedMissions = plan.missions.filter(m => m.status === "COMPLETED");
        const criticalMissions = incompleteMissions.filter(m => m.urgency === "critical");
        const importantMissions = incompleteMissions.filter(m => m.urgency === "important");
        const recommendedMissions = incompleteMissions.filter(m => m.urgency === "recommended");

        const totalEstimatedMinutes = incompleteMissions.reduce((s, m) => s + (m.estimatedMinutes ?? 0), 0);

        const assessmentCtx = plan.assessmentContext as {
          assessmentId?: string;
          assessmentTitle?: string;
          originalScore?: number;
          retakeEligible?: boolean;
        } | null;

        const materialCtx = plan.materialContext as {
          sources?: { title: string; role: string }[];
          coverageLevel?: string;
          sourceCount?: number;
        } | null;

        return (
          <div key={plan.id} className="space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-semibold">{plan.course.code} · {plan.course.title}</h3>
              {plan.readinessLevel && <ReadinessBadge level={plan.readinessLevel} />}
            </div>

            <PlanOverview
              courseCode={plan.course.code}
              courseTitle={plan.course.title}
              overview={plan.overview}
              readinessScore={plan.readinessScore ?? 0}
              readinessLevel={plan.readinessLevel ?? "NOT_STARTED"}
              progressState={plan.progressState}
              materialContext={materialCtx}
              assessmentContext={assessmentCtx}
              streak={0}
              totalMissions={plan.missions.length}
              completedMissions={completedMissions.length}
              totalEstimatedMinutes={totalEstimatedMinutes}
              misconceptionCount={criticalMissions.filter(m => m.type === "MISCONCEPTION_CORRECTION").length}
              gapCount={importantMissions.filter(m => m.type === "GAP_FILL").length}
              version={plan.version}
            />

            {criticalMissions.length > 0 && (
              <MissionGroup
                title="Critical — Fix Now"
                subtitle="These issues will cause repeated mistakes"
                accentClass="border-l-red-400 dark:border-l-red-600"
                icon={<Zap className="h-4 w-4 text-red-500" />}
                missions={criticalMissions}
                courseId={plan.course.id}
                highlightId={highlightId}
                missionRefs={missionRefs}
                onItemComplete={handleItemComplete}
              />
            )}

            {importantMissions.length > 0 && (
              <MissionGroup
                title="Important — Knowledge Gaps"
                subtitle="Areas where understanding needs focused work"
                accentClass="border-l-amber-400 dark:border-l-amber-600"
                icon={<Target className="h-4 w-4 text-amber-500" />}
                missions={importantMissions}
                courseId={plan.course.id}
                highlightId={highlightId}
                missionRefs={missionRefs}
                onItemComplete={handleItemComplete}
              />
            )}

            {recommendedMissions.length > 0 && (
              <MissionGroup
                title="Strengthen & Practice"
                subtitle="Build fluency and confidence"
                accentClass="border-l-blue-400 dark:border-l-blue-600"
                icon={<Sparkles className="h-4 w-4 text-blue-500" />}
                missions={recommendedMissions}
                courseId={plan.course.id}
                highlightId={highlightId}
                missionRefs={missionRefs}
                onItemComplete={handleItemComplete}
                defaultOpen={criticalMissions.length === 0 && importantMissions.length === 0}
              />
            )}

            {completedMissions.length > 0 && (
              <CompletedSection missions={completedMissions} courseId={plan.course.id} onItemComplete={handleItemComplete} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function PriorityCard({ label, count, color, description }: { label: string; count: number; color: "red" | "amber" | "blue"; description: string }) {
  const border = { red: "border-red-200/60 dark:border-red-800/60", amber: "border-amber-200/60 dark:border-amber-800/60", blue: "border-blue-200/60 dark:border-blue-800/60" };
  const text = { red: "text-red-600 dark:text-red-400", amber: "text-amber-600 dark:text-amber-400", blue: "text-blue-600 dark:text-blue-400" };

  return (
    <Card className={cn("transition-colors", border[color])}>
      <CardContent className="pt-4 pb-3">
        <p className={cn("text-2xl font-bold tabular-nums", text[color])}>{count}</p>
        <p className="text-sm font-medium mt-0.5">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

function MissionGroup({
  title,
  subtitle,
  accentClass,
  icon,
  missions,
  courseId,
  highlightId,
  missionRefs,
  onItemComplete,
  defaultOpen = true,
}: {
  title: string;
  subtitle: string;
  accentClass: string;
  icon: React.ReactNode;
  missions: SmartMission[];
  courseId: string;
  highlightId: string | null;
  missionRefs: React.RefObject<Record<string, HTMLDivElement | null>>;
  onItemComplete: (missionId: string, itemId: string) => Promise<void>;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  return (
    <div className={cn("border-l-2 pl-4", accentClass)}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-controls={contentId}
        className="flex w-full items-center gap-2 text-left group"
      >
        {icon}
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-semibold">
            {title}
            <span className="ml-1.5 font-normal text-muted-foreground">({missions.length})</span>
          </h4>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <motion.span animate={{ rotate: open ? 0 : -90 }} transition={{ duration: 0.2 }} className="shrink-0 text-muted-foreground">
          <ChevronDown className="h-4 w-4" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={contentId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="space-y-3 pt-3">
              {missions.map((mission) => (
                <div
                  key={mission.id}
                  ref={(el) => { if (missionRefs.current) missionRefs.current[mission.id] = el; }}
                  className={cn(
                    "space-y-2 transition-all duration-500",
                    highlightId === mission.id && "ring-2 ring-primary/30 rounded-xl p-2 -m-2"
                  )}
                >
                  <TopicCard
                    {...mission}
                    sourceAttribution={mission.sourceAttribution as Parameters<typeof TopicCard>[0]["sourceAttribution"]}
                    practiceQuestions={mission.practiceQuestions as Parameters<typeof TopicCard>[0]["practiceQuestions"]}
                    courseId={courseId}
                    onItemComplete={(itemId: string) => onItemComplete(mission.id, itemId)}
                  />
                  <MicroLessonGenerateButton
                    topicName={mission.title.replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, "")}
                    courseId={courseId}
                    onGenerated={() => {}}
                  />
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CompletedSection({ missions, courseId, onItemComplete }: { missions: SmartMission[]; courseId: string; onItemComplete: (missionId: string, itemId: string) => Promise<void> }) {
  const [show, setShow] = useState(false);

  return (
    <div>
      <button
        onClick={() => setShow(!show)}
        aria-expanded={show}
        className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        <motion.span animate={{ rotate: show ? 0 : -90 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="h-4 w-4" />
        </motion.span>
        Completed topics ({missions.length})
      </button>
      <AnimatePresence initial={false}>
        {show && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="space-y-3 pt-3">
              {missions.map((mission) => (
                <TopicCard
                  key={mission.id}
                  {...mission}
                  sourceAttribution={mission.sourceAttribution as Parameters<typeof TopicCard>[0]["sourceAttribution"]}
                  practiceQuestions={mission.practiceQuestions as Parameters<typeof TopicCard>[0]["practiceQuestions"]}
                  courseId={courseId}
                  onItemComplete={(itemId: string) => onItemComplete(mission.id, itemId)}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
