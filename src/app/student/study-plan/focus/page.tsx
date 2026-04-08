"use client";

import { useState, useRef, useCallback, useId, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { TopicCard } from "@/components/features/study-plan/topic-card";
import { PlanOverview } from "@/components/features/study-plan/plan-overview";
import { ReadinessBadge } from "@/components/features/study-plan/readiness-indicator";
import { MicroLessonGenerateButton } from "@/components/features/study-plan/micro-lesson-card";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { EmptyState } from "@/components/layout/empty-state";
import { useStudyPlan } from "@/hooks/use-study-plan";
import type { SmartMission } from "@/lib/services/study-plan-intelligence";
import { toast } from "sonner";
import {
  AlertTriangle,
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
        <div className="space-y-2 mb-8">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-96" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
    );
  }

  if (!smartView || smartView.plans.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Focus areas"
          description="Every mission Atlas has lined up for you, ranked by what matters most."
        />
        <Card>
          <CardContent>
            <EmptyState
              icon={Target}
              title="No focus areas yet"
              description="Complete an assessment so Atlas can analyze your performance and surface the topics that need attention."
              action={{ label: "Browse assessments", href: "/student/assessments" }}
              bordered
            />
          </CardContent>
        </Card>
      </div>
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
      <PageHeader
        title="Focus areas"
        description="Every mission Atlas has lined up for you, ranked by what matters most."
      />

      {/* Priority summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          label="Critical"
          value={criticalCount}
          icon={AlertTriangle}
          iconClassName="bg-destructive/10"
        />
        <StatCard
          label="Important"
          value={importantCount}
          icon={Target}
          iconClassName="bg-warning/10"
        />
        <StatCard
          label="Strengthen"
          value={recommendedCount}
          icon={Sparkles}
          iconClassName="bg-info/10"
        />
      </div>

      {/* Course filter */}
      {plans.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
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
                title="Critical — fix now"
                subtitle="These issues will cause repeated mistakes if left alone"
                accentClass="border-l-destructive/60"
                icon={<Zap className="h-4 w-4 text-destructive" />}
                missions={criticalMissions}
                courseId={plan.course.id}
                highlightId={highlightId}
                missionRefs={missionRefs}
                onItemComplete={handleItemComplete}
              />
            )}

            {importantMissions.length > 0 && (
              <MissionGroup
                title="Important — knowledge gaps"
                subtitle="Areas where your understanding needs focused work"
                accentClass="border-l-warning/60"
                icon={<Target className="h-4 w-4 text-warning" />}
                missions={importantMissions}
                courseId={plan.course.id}
                highlightId={highlightId}
                missionRefs={missionRefs}
                onItemComplete={handleItemComplete}
              />
            )}

            {recommendedMissions.length > 0 && (
              <MissionGroup
                title="Strengthen & practice"
                subtitle="Build fluency and lock in what you already know"
                accentClass="border-l-info/60"
                icon={<Sparkles className="h-4 w-4 text-info" />}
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
