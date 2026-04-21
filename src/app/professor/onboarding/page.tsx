import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  Users,
  FileText,
  ClipboardList,
  CalendarDays,
  Check,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ───────────────────────────────────────────────────────────────────────────
//  Professor onboarding checklist
//
//  Not a modal/wizard — just a server-rendered checklist that links out to
//  the existing flows (course-new, students, materials, assessment-wizard).
//  Each step's "complete" state is read from the DB, so the page is
//  re-entrant: a professor who jumps in mid-flow sees the right next step.
//
//  This is the first page a brand-new professor lands on (the empty-state
//  CTA on /professor/overview points here when courseCount === 0).
// ───────────────────────────────────────────────────────────────────────────

interface Step {
  key: string;
  icon: typeof BookOpen;
  title: string;
  desc: string;
  done: boolean;
  href: string;
  cta: string;
}

export default async function ProfessorOnboardingPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  // First course is the anchor for steps 2-4 — a professor with multiple
  // courses gets routed via the most-recently-created one. Power users will
  // skip onboarding entirely; this is for the first-time path.
  const firstCourse = await db.course.findFirst({
    where: { professorId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, code: true },
  });

  const syllabusEnabled = env.SYLLABUS_FEATURE === "on";

  const [enrollmentCount, materialCount, assessmentCount, syllabus] = firstCourse
    ? await Promise.all([
        db.enrollment.count({ where: { courseId: firstCourse.id } }),
        db.material.count({
          where: {
            OR: [
              { courseId: firstCourse.id },
              { userId: session.user.id, courseId: null },
            ],
          },
        }),
        db.assessment.count({ where: { courseId: firstCourse.id } }),
        syllabusEnabled
          ? db.syllabus.findUnique({
              where: { courseId: firstCourse.id },
              select: {
                id: true,
                isPublished: true,
                _count: { select: { weeks: true } },
              },
            })
          : Promise.resolve(null),
      ])
    : [0, 0, 0, null];

  const syllabusStep: Step | null = syllabusEnabled
    ? {
        key: "syllabus",
        icon: CalendarDays,
        title: "Upload course syllabus",
        desc:
          "Drop in your syllabus PDF — MasterAlp parses it into a week-by-week outline so daily practice aligns with where the class is. Optional but recommended.",
        done: !!syllabus?.isPublished,
        href: firstCourse
          ? `/professor/courses/${firstCourse.id}/syllabus`
          : "/professor/onboarding",
        cta: syllabus?.isPublished
          ? `${syllabus._count.weeks} weeks · published`
          : syllabus
            ? "Review & publish"
            : "Upload syllabus",
      }
    : null;

  const steps: Step[] = [
    {
      key: "course",
      icon: BookOpen,
      title: "Create your course",
      desc: "Title, code, and term — the basics. You can add topics and learning objectives later.",
      done: !!firstCourse,
      href: "/professor/courses/new",
      cta: firstCourse ? `${firstCourse.code} · ${firstCourse.title}` : "Create course",
    },
    ...(syllabusStep ? [syllabusStep] : []),
    {
      key: "roster",
      icon: Users,
      title: "Add students",
      desc: "Upload a CSV roster or paste emails. Students who haven't registered yet will be reported back so you can invite them.",
      done: enrollmentCount > 0,
      href: firstCourse ? `/professor/courses/${firstCourse.id}/students` : "/professor/onboarding",
      cta: enrollmentCount > 0
        ? `${enrollmentCount} enrolled`
        : "Upload roster",
    },
    {
      key: "materials",
      icon: FileText,
      title: "Upload course materials",
      desc: "Slides, PDFs, notes — MasterAlp parses them into a knowledge graph that powers AI explanations and grounded practice questions.",
      done: materialCount > 0,
      href: firstCourse
        ? `/professor/materials?courseId=${firstCourse.id}`
        : "/professor/materials",
      cta: materialCount > 0 ? `${materialCount} uploaded` : "Upload materials",
    },
    {
      key: "assessment",
      icon: ClipboardList,
      title: "Build your first assessment",
      desc: "Generate questions from your materials with AI, or build manually. Students can take it as soon as you publish.",
      done: assessmentCount > 0,
      href: firstCourse
        ? `/professor/courses/${firstCourse.id}/assessments/new`
        : "/professor/onboarding",
      cta: assessmentCount > 0
        ? `${assessmentCount} created`
        : "Build assessment",
    },
  ];

  const completed = steps.filter((s) => s.done).length;
  const allDone = completed === steps.length;
  const nextStepIndex = steps.findIndex((s) => !s.done);

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Get your course running"
        description={
          allDone
            ? "All set — you're ready to share MasterAlp with your students."
            : `Four short steps. ${completed}/${steps.length} done.`
        }
      />

      {/* Progress bar — visual anchor for "how far" */}
      <div className="mb-6 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full bg-primary transition-all duration-500"
          style={{ width: `${(completed / steps.length) * 100}%` }}
        />
      </div>

      <div className="space-y-3">
        {steps.map((step, i) => {
          const isNext = !step.done && i === nextStepIndex;
          // Steps 2-4 are gated on having a course — make that obvious rather
          // than silently broken.
          const blocked = !step.done && i > 0 && !firstCourse;
          return (
            <Card
              key={step.key}
              className={cn(
                "transition-colors",
                isNext && "border-primary/50 ring-1 ring-primary/20",
                blocked && "opacity-60"
              )}
            >
              <CardContent className="flex items-center gap-4 py-4">
                <div
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                    step.done
                      ? "bg-success/15 text-success"
                      : isNext
                        ? "bg-primary/10 text-primary"
                        : "bg-muted text-muted-foreground"
                  )}
                >
                  {step.done ? (
                    <Check className="h-5 w-5" />
                  ) : (
                    <step.icon className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold">{step.title}</p>
                    {step.done && (
                      <span className="text-xs text-muted-foreground">
                        · {step.cta}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {step.desc}
                  </p>
                </div>
                {!blocked && (
                  <Button
                    asChild
                    size="sm"
                    variant={isNext ? "default" : step.done ? "ghost" : "outline"}
                  >
                    <Link href={step.href}>
                      {step.done ? "Manage" : step.cta}
                      <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                )}
                {blocked && (
                  <span className="text-xs text-muted-foreground">
                    Create a course first
                  </span>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {allDone && firstCourse && (
        <Card className="mt-6 border-primary/30 bg-primary/5">
          <CardContent className="flex items-center gap-4 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">You&apos;re ready</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Share the course with students or jump into the dashboard.
              </p>
            </div>
            <Button asChild size="sm">
              <Link href={`/professor/courses/${firstCourse.id}`}>
                Go to course
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
