import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { MasteryCard } from "@/components/features/mastery/mastery-card";
import { StreakBadge } from "@/components/features/study-plan/streak-badge";
import { WelcomeTour } from "@/components/features/onboarding/welcome-tour";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { MemoryWhisper } from "@/components/path/MemoryWhisper";
import { buildPathViewModel } from "@/lib/services/path-view-model";
import type { PathViewModel } from "@/lib/types/path";
import {
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  Zap,
  Target,
  ArrowRight,
  MessageSquare,
} from "lucide-react";
import Link from "next/link";

export default async function StudentDashboard() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { onboardedAt: true },
  });

  if (!user?.onboardedAt) {
    redirect("/onboarding");
  }

  const [
    enrollments,
    recentAttempts,
    upcomingAssessments,
    studyPlans,
    streaks,
    misconceptions,
    activeInterventions,
  ] = await Promise.all([
    db.enrollment.findMany({
      where: { studentId: session.user.id },
      include: {
        course: { select: { id: true, title: true, code: true, universityId: true } },
      },
      orderBy: { enrolledAt: "desc" },
    }),
    db.assessmentAttempt.findMany({
      where: { studentId: session.user.id, status: "GRADED" },
      include: {
        assessment: {
          select: {
            title: true,
            type: true,
            courseId: true,
            course: { select: { title: true } },
          },
        },
      },
      orderBy: { submittedAt: "desc" },
      take: 5,
    }),
    db.assessment.findMany({
      where: {
        status: "PUBLISHED",
        course: {
          enrollments: { some: { studentId: session.user.id } },
        },
        attempts: {
          none: {
            studentId: session.user.id,
            status: "GRADED",
          },
        },
      },
      include: {
        course: { select: { title: true, code: true } },
      },
      orderBy: [{ closesAt: "asc" }, { publishedAt: "desc" }],
      take: 8,
    }),
    db.studyPlan.findMany({
      where: { studentId: session.user.id, status: "ACTIVE" },
      include: {
        course: { select: { id: true, title: true, code: true } },
        missions: {
          where: { status: { in: ["PENDING", "IN_PROGRESS"] } },
          include: { items: { orderBy: { sortOrder: "asc" } } },
          orderBy: { sortOrder: "asc" },
          take: 3,
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.studentStreak.findMany({
      where: { studentId: session.user.id },
    }),
    db.conceptMastery.findMany({
      where: {
        studentId: session.user.id,
        hasMisconceptions: true,
      },
      include: {
        concept: { select: { name: true } },
        course: { select: { title: true } },
      },
      take: 5,
    }),
    db.intervention.findMany({
      where: {
        studentId: session.user.id,
        status: "ACTIVE",
      },
      include: {
        teacher: { select: { name: true } },
        course: { select: { title: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
  ]);

  const topStreak = streaks.reduce(
    (max, s) => (s.currentStreak > max ? s.currentStreak : max),
    0,
  );

  // Each mission belongs to its parent StudyPlan's course; flatMap loses
  // that link, so we re-attach it per-mission so the row can show the
  // course code without changing schema.
  const todaysMissions = studyPlans
    .flatMap((p) => p.missions.map((m) => ({ mission: m, course: p.course })))
    .slice(0, 3);
  const hasActivePlan = studyPlans.length > 0;

  // Primary course for the intelligent hero + memory whisper. Most
  // recently-updated active plan wins; otherwise the most recent
  // enrollment. Both queries are sorted desc so [0] is "most recent."
  const primaryEnrollment =
    studyPlans[0]?.course
      ? enrollments.find((e) => e.course.id === studyPlans[0].course.id)
      : enrollments[0];

  let primaryVm: PathViewModel | null = null;
  if (primaryEnrollment) {
    try {
      primaryVm = await buildPathViewModel({
        studentId: session.user.id,
        courseId: primaryEnrollment.course.id,
        universityId: primaryEnrollment.course.universityId,
      });
    } catch (err) {
      logger.warn("dashboard: buildPathViewModel failed; falling back", {
        userId: session.user.id,
        courseId: primaryEnrollment.course.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const isFreshAccount =
    enrollments.length === 0 ||
    (studyPlans.length === 0 && recentAttempts.length === 0);

  return (
    <div className="space-y-8">
      <WelcomeTour />

      <PageHeader
        title={`Welcome back, ${session.user.name?.split(" ")[0] ?? "Student"}`}
        description={
          hasActivePlan
            ? `You have ${todaysMissions.length} mission${todaysMissions.length !== 1 ? "s" : ""} waiting.`
            : "Here's your learning overview."
        }
      >
        <StreakBadge streak={topStreak} />
      </PageHeader>

      {isFreshAccount ? (
        <FreshAccountCard
          hasEnrollment={enrollments.length > 0}
          firstCourseId={enrollments[0]?.course.id ?? null}
          firstCourseTitle={enrollments[0]?.course.title ?? null}
        />
      ) : (
        <>
          {primaryVm && primaryEnrollment ? (
            <IntelligentHero vm={primaryVm} courseId={primaryEnrollment.course.id} />
          ) : hasActivePlan ? (
            <FallbackHero
              missionCount={todaysMissions.length}
              streak={topStreak}
            />
          ) : null}

          {primaryVm?.topMemoryEntry && primaryEnrollment ? (
            <MemoryWhisper
              entry={primaryVm.topMemoryEntry}
              courseId={primaryEnrollment.course.id}
            />
          ) : null}

          {hasActivePlan && todaysMissions.length > 0 && (
            <div className="masteralp-card overflow-hidden animate-in-up stagger-1">
              <div className="h-1 bg-gradient-to-r from-primary via-primary/50 to-transparent" />
              <div className="p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/8">
                    <Zap className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold">Today&apos;s Plan</h2>
                    <p className="text-[11px] text-muted-foreground">
                      {todaysMissions.length} {todaysMissions.length === 1 ? "mission" : "missions"} to complete
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {todaysMissions.map(({ mission, course }) => {
                    const completedItems = mission.items.filter((i) => i.isCompleted).length;
                    const totalItems = mission.items.length;
                    const pct = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
                    const href = `/student/courses/${course.id}/mastery-path/path`;
                    return (
                      <Link
                        key={mission.id}
                        href={href}
                        className="mission-card flex items-center gap-3 border-l-4 border-l-primary/30 hover:border-l-primary"
                      >
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                            mission.type === "MISCONCEPTION_CORRECTION"
                              ? "bg-destructive/8"
                              : mission.type === "PRACTICE_DRILL"
                                ? "bg-info/8"
                                : "bg-warning/8"
                          }`}
                        >
                          {mission.type === "MISCONCEPTION_CORRECTION" ? (
                            <Target className="h-4 w-4 text-destructive" />
                          ) : mission.type === "PRACTICE_DRILL" ? (
                            <BookOpen className="h-4 w-4 text-info" />
                          ) : (
                            <Zap className="h-4 w-4 text-warning" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-sm truncate">{mission.title}</p>
                            <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] font-semibold tabular-nums text-muted-foreground">
                              {course.code}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-1.5">
                            <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden max-w-32">
                              <div
                                className="h-full bg-primary rounded-full transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[10px] text-muted-foreground font-medium tabular-nums">
                              {completedItems}/{totalItems}
                            </span>
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 text-muted-foreground/30 shrink-0" />
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeInterventions.length > 0 && (
            <div className="masteralp-card overflow-hidden animate-in-up stagger-2">
              <div className="p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-info/8 shrink-0">
                    <MessageSquare className="h-5 w-5 text-info" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-bold">Professor Messages</p>
                    <p className="text-[11px] text-muted-foreground">{activeInterventions.length} new</p>
                  </div>
                </div>
                <div className="space-y-2">
                  {activeInterventions.map((intervention) => (
                    <div key={intervention.id} className="rounded-xl border border-info/15 bg-info/3 p-3.5">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-semibold">{intervention.title}</span>
                        <span className="text-[11px] text-muted-foreground">· {intervention.teacher.name}</span>
                      </div>
                      {intervention.message && (
                        <p className="text-sm text-muted-foreground line-clamp-2">{intervention.message}</p>
                      )}
                      <p className="text-[10px] text-muted-foreground/60 mt-1.5 font-medium">
                        {intervention.course.code}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {misconceptions.length > 0 && (
            <div className="masteralp-card overflow-hidden animate-in-up stagger-3">
              <div className="h-0.5 bg-gradient-to-r from-destructive/60 to-transparent" />
              <div className="p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-destructive/8 shrink-0">
                    <Target className="h-5 w-5 text-destructive" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Needs Your Attention</p>
                    <p className="text-[11px] text-muted-foreground">
                      {misconceptions.length} misconception{misconceptions.length !== 1 ? "s" : ""} detected
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {misconceptions.map((m) => (
                    <MasteryCard
                      key={m.id}
                      name={m.concept.name}
                      score={m.score}
                      level={m.level}
                      hasMisconceptions={m.hasMisconceptions}
                      isUnstable={m.isUnstable}
                    />
                  ))}
                </div>
                <Link
                  href="/student/progress"
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
                >
                  View all mastery progress
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="masteralp-card overflow-hidden">
              <div className="p-6">
                <h2 className="text-base font-bold mb-4">Recent Results</h2>
                {recentAttempts.length === 0 ? (
                  <EmptyState
                    icon={GraduationCap}
                    title="No results yet"
                    description="Complete an assessment to see your scores and feedback here."
                    action={{ label: "Browse assessments", href: "/student/assessments" }}
                    compact
                    bordered
                  />
                ) : (
                  <ul className="divide-y divide-border">
                    {recentAttempts.map((attempt) => (
                      <li key={attempt.id}>
                        <Link
                          href={`/student/assessments/${attempt.assessmentId}/results/${attempt.id}`}
                          className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/50"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{attempt.assessment.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {attempt.assessment.course.title}
                              {attempt.submittedAt
                                ? ` · ${new Date(attempt.submittedAt).toLocaleDateString()}`
                                : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {attempt.percentage != null ? (
                              <span
                                className={`text-sm font-semibold tabular-nums ${
                                  attempt.percentage >= 70
                                    ? "text-success"
                                    : attempt.percentage >= 50
                                      ? "text-warning"
                                      : "text-destructive"
                                }`}
                              >
                                {Math.round(attempt.percentage)}%
                              </span>
                            ) : null}
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="masteralp-card overflow-hidden">
              <div className="p-6">
                <h2 className="text-base font-bold mb-4">Upcoming Assessments</h2>
                {upcomingAssessments.length === 0 ? (
                  <EmptyState
                    icon={ClipboardCheck}
                    title="You're all caught up"
                    description="No open assessments right now. Check back later."
                    compact
                    bordered
                  />
                ) : (
                  <ul className="divide-y divide-border">
                    {upcomingAssessments.map((a) => (
                      <li key={a.id}>
                        <Link
                          href={`/student/assessments/${a.id}`}
                          className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/50"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{a.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {a.course.code} &middot; {a.course.title}
                              {a.closesAt
                                ? ` · Due ${new Date(a.closesAt).toLocaleDateString()}`
                                : ""}
                            </p>
                          </div>
                          <Badge variant="secondary" className="shrink-0 capitalize text-xs">
                            {a.type.toLowerCase()}
                          </Badge>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The intelligent hero — uses the same Tactician-driven copy that lives
 * on the Path page. Replaces the prior generic "Continue studying"
 * gradient block. We keep the gradient block style but pour in real
 * data: feeling word as eyebrow, Tactician's actionText as headline,
 * bodyText as the why-line.
 */
function IntelligentHero({
  vm,
  courseId,
}: {
  vm: PathViewModel;
  courseId: string;
}) {
  const eyebrow = vm.feelingWord ? capitalize(vm.feelingWord) : "Today";
  const minutes = vm.hero.estimatedMinutes;
  const minuteHint = minutes > 0 ? `${minutes} min` : null;
  return (
    <Link
      href={`/student/courses/${courseId}/mastery-path/path`}
      className="block rounded-2xl bg-gradient-to-br from-primary to-primary/80 p-6 text-white shadow-lg hover:shadow-xl transition-shadow animate-in-up"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">
        {eyebrow}
      </p>
      <p className="mt-2 text-xl font-bold leading-snug text-balance">
        {vm.hero.actionText}
      </p>
      {vm.hero.bodyText ? (
        <p className="mt-2 text-sm text-white/80 leading-relaxed">
          {vm.hero.bodyText}
        </p>
      ) : null}
      <div className="mt-4 flex items-center gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
          Start session
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
        {minuteHint ? (
          <span className="text-xs text-white/70">~{minuteHint}</span>
        ) : null}
      </div>
    </Link>
  );
}

function FallbackHero({ missionCount, streak }: { missionCount: number; streak: number }) {
  return (
    <Link
      href="/student/mastery-path"
      className="block rounded-2xl bg-gradient-to-br from-primary to-primary/80 p-5 text-white shadow-lg hover:shadow-xl transition-shadow animate-in-up"
    >
      <div className="flex items-center gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm">
          <Zap className="h-6 w-6" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-lg font-bold">Continue studying</p>
          <p className="text-sm text-white/70">
            {missionCount > 0
              ? `${missionCount} mission${missionCount !== 1 ? "s" : ""} waiting`
              : "Pick up where you left off"}
            {streak >= 2 ? ` · ${streak}-day streak` : ""}
          </p>
        </div>
        <ArrowRight className="h-5 w-5 text-white/60 shrink-0" />
      </div>
    </Link>
  );
}

function FreshAccountCard({
  hasEnrollment,
  firstCourseId,
  firstCourseTitle,
}: {
  hasEnrollment: boolean;
  firstCourseId: string | null;
  firstCourseTitle: string | null;
}) {
  if (!hasEnrollment) {
    return (
      <div className="masteralp-card overflow-hidden animate-in-up">
        <div className="p-6 sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Get started
          </p>
          <h2 className="mt-2 text-xl font-bold leading-snug">
            Join your first course
          </h2>
          <p className="mt-2 text-sm text-muted-foreground max-w-prose">
            Atlas works alongside your professor&apos;s syllabus. Use the join
            code they share to add your first course — your path appears
            here as soon as you do.
          </p>
          <Link
            href="/student/join"
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform duration-150 hover:translate-y-[-1px]"
          >
            Join a course
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="masteralp-card overflow-hidden animate-in-up">
      <div className="p-6 sm:p-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Try a session
        </p>
        <h2 className="mt-2 text-xl font-bold leading-snug">
          Start with {firstCourseTitle}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground max-w-prose">
          Atlas builds your plan from each session. Run one to populate
          your home, your map, and your tutor.
        </p>
        {firstCourseId ? (
          <Link
            href={`/student/courses/${firstCourseId}/mastery-path/path`}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform duration-150 hover:translate-y-[-1px]"
          >
            Open path
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1);
}
