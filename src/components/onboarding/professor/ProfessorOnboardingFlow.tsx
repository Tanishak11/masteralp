"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { OnboardingWizard, type OnboardingStepDef } from "../OnboardingWizard";
import { Button } from "@/components/ui/button";
import {
  Check,
  ArrowRight,
  BookOpen,
  Users,
  FileText,
  ClipboardList,
  CalendarDays,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 6 — Professor 5-step interactive onboarding.
 *
 * Replaces the prior server-rendered checklist. Server component
 * resolves DB state and passes it as `state`; this client wizard
 * shows a mascot-narrated step per item, with each step's primary
 * CTA either linking out to the existing flow (course-new, syllabus,
 * etc.) or marking the step complete based on the DB state.
 *
 * Re-entrance: `initialStepIndex` is pre-calculated so a returning
 * professor lands on the first incomplete step.
 */

export interface ProfessorOnboardingState {
  firstCourseId?: string;
  firstCourseLabel?: string;
  hasCourse: boolean;
  syllabusEnabled: boolean;
  hasSyllabusPublished: boolean;
  enrollmentCount: number;
  materialCount: number;
  assessmentCount: number;
}

export function ProfessorOnboardingFlow({
  state,
}: {
  state: ProfessorOnboardingState;
}) {
  const router = useRouter();

  const courseUrl = state.firstCourseId
    ? `/professor/courses/${state.firstCourseId}`
    : "/professor/courses/new";
  const syllabusUrl = state.firstCourseId
    ? `/professor/courses/${state.firstCourseId}/syllabus`
    : "/professor/onboarding";
  const rosterUrl = state.firstCourseId
    ? `/professor/courses/${state.firstCourseId}/students`
    : "/professor/onboarding";
  const materialsUrl = state.firstCourseId
    ? `/professor/materials?courseId=${state.firstCourseId}`
    : "/professor/materials";
  const assessmentUrl = state.firstCourseId
    ? `/professor/courses/${state.firstCourseId}/assessments/new`
    : "/professor/onboarding";

  const items = [
    {
      id: "course",
      mascot: "encouraging" as const,
      title: "Create your course",
      narration:
        "Title, code, and term — the basics. You can add topics and learning objectives later.",
      icon: BookOpen,
      done: state.hasCourse,
      doneLabel: state.firstCourseLabel ?? "Course created",
      cta: state.hasCourse ? "Manage course" : "Create course",
      href: courseUrl,
    },
    ...(state.syllabusEnabled
      ? [
          {
            id: "syllabus",
            mascot: "thinking" as const,
            title: "Upload your syllabus",
            narration:
              "Drop in a PDF — Atlas parses it into a week-by-week outline so practice tracks where the class is.",
            icon: CalendarDays,
            done: state.hasSyllabusPublished,
            doneLabel: "Syllabus published",
            cta: state.hasSyllabusPublished ? "Manage syllabus" : "Upload syllabus",
            href: syllabusUrl,
            blocked: !state.hasCourse,
          },
        ]
      : []),
    {
      id: "roster",
      mascot: "encouraging" as const,
      title: "Add your students",
      narration:
        "Paste emails or upload a CSV. Students who haven't registered yet will be reported back so you can invite them.",
      icon: Users,
      done: state.enrollmentCount > 0,
      doneLabel: `${state.enrollmentCount} enrolled`,
      cta: state.enrollmentCount > 0 ? "Manage roster" : "Add roster",
      href: rosterUrl,
      blocked: !state.hasCourse,
    },
    {
      id: "materials",
      mascot: "focused" as const,
      title: "Upload course materials",
      narration:
        "Slides, PDFs, notes. Atlas builds a knowledge graph from them that powers grounded practice questions.",
      icon: FileText,
      done: state.materialCount > 0,
      doneLabel: `${state.materialCount} uploaded`,
      cta: state.materialCount > 0 ? "Manage materials" : "Upload materials",
      href: materialsUrl,
      blocked: !state.hasCourse,
    },
    {
      id: "assessment",
      mascot: "summit-flag" as const,
      title: "Build your first assessment",
      narration:
        "Generate questions from your materials with the Examiner, or build manually. Publish when you're ready.",
      icon: ClipboardList,
      done: state.assessmentCount > 0,
      doneLabel: `${state.assessmentCount} created`,
      cta: state.assessmentCount > 0 ? "Manage assessments" : "Build assessment",
      href: assessmentUrl,
      blocked: !state.hasCourse,
    },
  ];

  const initialStepIndex = items.findIndex((it) => !it.done);

  const steps: OnboardingStepDef[] = items.map((item, i) => ({
    id: item.id,
    mascot: item.mascot,
    title: item.title,
    narration: item.narration,
    hideNextButton: true,
    render: ({ next }) => (
      <div className="max-w-md mx-auto">
        <div
          className={cn(
            "rounded-pebble border bg-surface-canvas px-4 py-4 flex items-center gap-3",
            item.done
              ? "border-progress/40 bg-progress-soft/30"
              : item.blocked
                ? "border-border opacity-60"
                : "border-momentum/40",
          )}
        >
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-tile",
              item.done
                ? "bg-progress-soft text-progress-deep"
                : "bg-surface-elevated text-ink-muted",
            )}
          >
            {item.done ? <Check className="h-5 w-5" /> : <item.icon className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink-strong">{item.title}</p>
            {item.done && (
              <p className="text-xs text-ink-muted mt-0.5">{item.doneLabel}</p>
            )}
            {item.blocked && (
              <p className="text-xs text-ink-muted mt-0.5">
                Create a course first.
              </p>
            )}
          </div>
        </div>
        <div className="mt-5 flex items-center gap-3 justify-end">
          {item.blocked ? null : (
            <Button asChild className="rounded-pill">
              <Link href={item.href}>
                {item.cta}
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          )}
          {(item.done || item.blocked) && i < items.length - 1 && (
            <Button variant="outline" onClick={next} className="rounded-pill">
              Next step
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          )}
          {i === items.length - 1 && item.done && (
            <Button onClick={next} className="rounded-pill bg-progress text-white border-0">
              Take me to my dashboard
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    ),
  }));

  return (
    <OnboardingWizard
      steps={steps}
      nested
      initialStepIndex={initialStepIndex >= 0 ? initialStepIndex : 0}
      onFinish={async () => {
        if (state.firstCourseId) {
          router.push(`/professor/courses/${state.firstCourseId}`);
        } else {
          router.push("/professor/overview");
        }
      }}
      onSkip={() => router.push("/professor/overview")}
    />
  );
}
