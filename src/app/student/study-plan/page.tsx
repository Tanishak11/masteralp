"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useSession } from "next-auth/react";
import {
  BookOpen,
  Sparkles,
  Loader2,
  Play,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { useEffectiveStudyPlan } from "@/hooks/use-baseline-path";

import { MasteryPathShell } from "@/components/features/study-plan/mastery-path/mastery-path-shell";
import { OverviewTab } from "@/components/features/study-plan/mastery-path/overview-tab";
import { StudyPlanTab } from "@/components/features/study-plan/mastery-path/study-plan-tab";
import { TasksTab } from "@/components/features/study-plan/mastery-path/tasks-tab";
import { TopicsTab } from "@/components/features/study-plan/mastery-path/topics-tab";
import { PracticeTab } from "@/components/features/study-plan/mastery-path/practice-tab";
import { AnalyticsTab } from "@/components/features/study-plan/mastery-path/analytics-tab";
import { TutorTab } from "@/components/features/study-plan/mastery-path/tutor-tab";
import {
  CourseFilterPills,
  useCourseFilter,
} from "@/components/features/study-plan/mastery-path/course-filter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export default function MasteryPathPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MasteryPathView />
    </Suspense>
  );
}

function MasteryPathView() {
  const router = useRouter();
  const { data: session } = useSession();
  const { data: smart, isLoading, isBaseline } = useEffectiveStudyPlan();

  const { courseId, setCourseId } = useCourseFilter(smart?.plans ?? []);

  const firstName = session?.user?.name?.split(" ")[0] ?? undefined;

  if (isLoading && !smart) return <PageSkeleton />;

  if (!smart) return <EmptyState />;

  // Server is still building a tailored plan — show the friendly building UI.
  if (smart.plans.length === 0 && smart.isBuildingPlan) return <BuildingState />;

  // No plans AND the baseline couldn't synthesize anything either.
  if (smart.plans.length === 0) return <EmptyState />;

  // Baseline banner: tell the student the path is synthesized from the
  // syllabus while their tailored plan is being prepared.
  const baselineBanner = isBaseline ? (
    <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5 text-xs">
      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
      <div className="min-w-0">
        <p className="font-semibold text-foreground">Your baseline path is ready</p>
        <p className="text-muted-foreground">
          We built this from your course&rsquo;s syllabus and topics. Finish a few missions or
          take an assessment and MasterAlp will upgrade it with a tailored, adaptive plan.
        </p>
      </div>
    </div>
  ) : null;

  // Active session banner (above shell): resume call-to-action.
  const resumeBanner =
    smart.activeSession ? (
      <motion.button
        type="button"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={() =>
          router.push(
            `/student/study-plan/session/${smart.activeSession!.sessionId}`
          )
        }
        className="group flex w-full items-center gap-3 rounded-xl border-2 border-primary/30 bg-primary/5 px-4 py-3 text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Play className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            Resume: {smart.activeSession.topicName}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {smart.activeSession.phase.replace(/_/g, " ").toLowerCase()} phase
          </p>
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
      </motion.button>
    ) : smart.freshness?.isStale ? (
      <div className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-primary" />
        Your plan is refreshing based on recent activity…
      </div>
    ) : null;

  return (
    <MasteryPathShell
      headerBanner={
        <>
          {baselineBanner}
          {resumeBanner}
        </>
      }
      courseFilter={
        smart.plans.length > 1 ? (
          <CourseFilterPills
            plans={smart.plans}
            courseId={courseId}
            onChange={setCourseId}
          />
        ) : null
      }
      tabs={{
        overview: <OverviewTab firstName={firstName} />,
        plan: <StudyPlanTab />,
        tasks: <TasksTab />,
        topics: <TopicsTab />,
        practice: <PracticeTab />,
        tutor: <TutorTab />,
        analytics: <AnalyticsTab />,
      }}
    />
  );
}

// ─── Loading / Empty / Building states ──────────────────────────────────

function PageSkeleton() {
  return (
    <div className="space-y-5 pb-16">
      <div className="flex items-center gap-3">
        <Skeleton className="h-11 w-11 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-4 w-60" />
        </div>
      </div>
      <div className="flex gap-1.5 overflow-hidden">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-24 rounded-lg" />
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton
            key={i}
            className={i === 0 || i === 2 ? "h-48 rounded-xl xl:col-span-2" : "h-48 rounded-xl"}
          />
        ))}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center space-y-4">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
        <BookOpen className="h-8 w-8 text-primary" />
      </div>
      <h2 className="text-xl font-bold">Waiting on course materials</h2>
      <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
        MasterAlp builds your Mastery Path from the materials your professor uploads. Your
        study plan will appear here once they&rsquo;ve added at least one.
      </p>
      <Button variant="outline" size="sm" asChild>
        <Link href="/student/courses">View my courses</Link>
      </Button>
    </div>
  );
}

function BuildingState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center space-y-6">
      <div className="relative">
        <div className="absolute inset-0 animate-ping rounded-2xl bg-primary/20" />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
          <Sparkles className="h-8 w-8" />
        </div>
      </div>
      <div className="space-y-2">
        <h2 className="text-xl font-bold">Building your Mastery Path…</h2>
        <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
          MasterAlp is reading your materials, finding key concepts, and creating practice
          questions. This takes about a minute.
        </p>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        You can leave — it&rsquo;ll be ready when you come back.
      </div>
    </div>
  );
}
