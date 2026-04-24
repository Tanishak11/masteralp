"use client";

import { useMemo } from "react";
import { MessageCircle, BookOpen } from "lucide-react";
import { useEffectiveStudyPlan } from "@/hooks/use-baseline-path";
import { TutorChat } from "@/components/features/study-plan/tutor-chat";
import {
  ALL_COURSES,
  useCourseFilter,
} from "@/components/features/study-plan/mastery-path/course-filter";
import { Skeleton } from "@/components/ui/skeleton";

// ─── Mastery Path → AI Tutor tab ────────────────────────────────────────
//
// Surfaces the existing <TutorChat /> inside the Mastery Path shell so
// a student can ask the tutor anything about a course from the same
// place they see their plan + topics + practice.
//
// Scoping:
//  - If the student is enrolled in one course, we use it automatically.
//  - If multiple and "All" is selected, we prompt them to pick a course
//    from the filter pills — the tutor can't meaningfully answer across
//    courses (context would collide).

export function TutorTab() {
  const { data: smart, isLoading } = useEffectiveStudyPlan();
  const plans = useMemo(() => smart?.plans ?? [], [smart]);
  const { courseId, selectedPlan } = useCourseFilter(plans);

  // Loading skeleton — mirrors the other tabs' loading states.
  if (isLoading && !smart) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-9 w-48 rounded-lg" />
        <Skeleton className="h-[520px] w-full rounded-xl" />
      </div>
    );
  }

  // No plans yet — parent page shows the Empty / Building states before
  // we mount, so reaching this branch means the student has zero enrolled
  // courses with materials. Stay silent-ish rather than duplicate copy.
  if (plans.length === 0) {
    return <EmptyPrompt />;
  }

  // Resolve the courseId the TutorChat should be scoped to.
  //   - Single-course students: always use their one course.
  //   - Multi-course + "All": ask them to pick.
  //   - Multi-course + specific course: use that course.
  const effectiveCourseId =
    plans.length === 1
      ? plans[0].course.id
      : courseId === ALL_COURSES
        ? null
        : selectedPlan?.course.id ?? null;

  if (!effectiveCourseId) {
    return <PickCoursePrompt />;
  }

  return (
    <div className="rounded-2xl border border-border/60 bg-card/60 p-3 sm:p-4">
      <TutorChat
        courseId={effectiveCourseId}
        className="max-h-[calc(100vh-260px)] min-h-[520px]"
      />
    </div>
  );
}

function EmptyPrompt() {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/60 bg-card/40 py-16 px-6 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <MessageCircle className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold">Tutor is waiting on a course</h3>
      <p className="mt-1.5 text-sm text-muted-foreground max-w-sm leading-relaxed">
        As soon as you&rsquo;re enrolled in a course with materials, your AI
        tutor will be ready to help you study.
      </p>
    </div>
  );
}

function PickCoursePrompt() {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/60 bg-card/40 py-16 px-6 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <BookOpen className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold">Pick a course to chat about</h3>
      <p className="mt-1.5 text-sm text-muted-foreground max-w-sm leading-relaxed">
        Your AI tutor needs to know which course you&rsquo;re asking about.
        Select one from the course pills above, and the chat will open here.
      </p>
    </div>
  );
}
