import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { BookOpen, Target, Lightbulb, CheckCircle2, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { CompleteRemediationButton } from "./complete-remediation-button";

type TagPerf = {
  id: string;
  name: string;
  correct: number;
  total: number;
  percentage: number;
};

type AiExplanation = { area: string; explanation: string; priority: number };

type PracticeQuestion = { prompt: string; relatedArea: string; difficulty: string };

type RecommendedMaterial = {
  title?: string;
  materialId?: string;
  id?: string;
  type?: string;
  url?: string;
  fileUrl?: string;
  source?: string;
  relatedArea?: string;
  reason?: string;
  description?: string;
};

export default async function StudentStudyPlanDetailPage({
  params,
}: {
  params: Promise<{ assessmentId: string; attemptId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { assessmentId, attemptId } = await params;

  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId, studentId: session.user.id },
    include: {
      assessment: { select: { title: true, type: true, courseId: true, policy: true } },
      diagnostic: true,
      remediation: true,
    },
  });

  if (!attempt || attempt.assessmentId !== assessmentId) {
    notFound();
  }

  const weakTopics = (attempt.diagnostic?.weakTopics as unknown as TagPerf[]) || [];
  const weakConcepts = (attempt.diagnostic?.weakConcepts as unknown as TagPerf[]) || [];
  const weakAreas: { label: string; perf: TagPerf }[] = [
    ...weakTopics.map((perf) => ({ label: "Topic", perf })),
    ...weakConcepts.map((perf) => ({ label: "Concept", perf })),
  ];

  const aiExplanations =
    ((attempt.remediation?.aiExplanations as unknown as AiExplanation[]) || []).slice().sort(
      (a, b) => a.priority - b.priority
    );

  const practiceQuestions =
    (attempt.remediation?.practiceQuestions as unknown as PracticeQuestion[]) || [];

  const recommendedMaterials =
    (attempt.remediation?.recommendedMaterials as unknown as RecommendedMaterial[]) || [];
  const materialList = Array.isArray(recommendedMaterials) ? recommendedMaterials : [];

  const policy = attempt.assessment.policy;
  const remediationRequired = policy?.remediationRequired ?? false;
  const retakesEnabled = policy?.retakesEnabled ?? false;
  const remediationStatus = attempt.remediation?.status;
  const remediationComplete = remediationStatus === "COMPLETED";
  const canShowRetakeCta =
    retakesEnabled &&
    (!remediationRequired || (attempt.remediation != null && remediationComplete));

  const scoreLabel =
    attempt.percentage != null
      ? `${Math.round(attempt.percentage)}%`
      : attempt.totalScore != null && attempt.maxPossible != null
        ? `${attempt.totalScore} / ${attempt.maxPossible} pts`
        : "—";

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <Button variant="ghost" size="sm" className="-ml-2 mb-4 text-muted-foreground" asChild>
          <Link href={`/student/assessments/${assessmentId}`}>
            <ArrowLeft className="h-4 w-4" />
            Back to assessment
          </Link>
        </Button>

        <p className="text-sm font-medium text-primary">Here&apos;s your path to improvement</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{attempt.assessment.title}</h1>
        <p className="mt-2 text-muted-foreground">
          You put in real effort on this {attempt.assessment.type.toLowerCase()}. Use this plan to
          strengthen what needs attention—you&apos;ve got a clear way forward.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge variant="secondary">Your score: {scoreLabel}</Badge>
          {attempt.remediation && (
            <Badge variant="outline">
              Study plan:{" "}
              {remediationComplete
                ? "Completed"
                : remediationStatus === "IN_PROGRESS"
                  ? "In progress"
                  : "Not started"}
            </Badge>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg">Areas to focus on</CardTitle>
          </div>
          <p className="text-sm text-muted-foreground">
            These are the spots where a bit of targeted practice will pay off the most.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          {weakAreas.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No weak areas were flagged—nice work overall. You can still use the steps below if
              your instructor added guidance.
            </p>
          ) : (
            weakAreas.map(({ label, perf }, index) => (
              <div key={`${label}-${perf.id ?? perf.name}-${index}`} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{perf.name}</span>
                    <Badge variant="outline" className="text-xs font-normal">
                      {label}
                    </Badge>
                  </div>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {perf.correct}/{perf.total} correct · {Math.round(perf.percentage)}%
                  </span>
                </div>
                <Progress
                  value={Math.min(100, Math.max(0, perf.percentage))}
                  className="h-1.5"
                />
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg">Recommended study steps</CardTitle>
          </div>
          <p className="text-sm text-muted-foreground">
            Prioritized guidance tailored to what you missed—work through them in order when you
            can.
          </p>
        </CardHeader>
        <CardContent>
          {aiExplanations.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No AI study notes were generated for this attempt yet. Check back after your instructor
              runs remediation, or focus on the areas above with your course materials.
            </p>
          ) : (
            <ol className="space-y-4">
              {aiExplanations.map((item, index) => (
                <li key={`${item.area}-${item.priority}-${index}`} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-medium text-primary">
                    {index + 1}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium leading-snug">{item.area}</p>
                    <p className="text-sm text-muted-foreground leading-relaxed">{item.explanation}</p>
                    <Badge variant="secondary" className="text-xs font-normal">
                      Priority {item.priority}
                    </Badge>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {practiceQuestions.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Practice questions</CardTitle>
            <p className="text-sm text-muted-foreground">
              Try these on paper or with a study partner—working the ideas actively helps them stick.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {practiceQuestions.map((q, i) => (
              <div key={`${q.relatedArea}-${i}`} className="rounded-lg border bg-muted/30 p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{q.relatedArea}</Badge>
                  <Badge variant="secondary" className="capitalize">
                    {String(q.difficulty ?? "practice").toLowerCase()}
                  </Badge>
                </div>
                <p className="text-sm leading-relaxed">{q.prompt}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg">Recommended materials</CardTitle>
          </div>
          <p className="text-sm text-muted-foreground">
            Resources aligned with the areas above—skim for context, then dive deeper where you need
            it.
          </p>
        </CardHeader>
        <CardContent>
          {materialList.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No materials were linked to this plan. Ask your instructor or use your course library
              for readings and slides on these topics.
            </p>
          ) : (
            <ul className="space-y-3">
              {materialList.map((m, i) => {
                const title = m.title ?? m.description ?? "Course material";
                const href = m.url ?? m.fileUrl ?? m.source ?? null;
                const inner = (
                  <>
                    <p className="font-medium">{title}</p>
                    {m.type && (
                      <Badge variant="outline" className="mt-1 w-fit text-xs font-normal capitalize">
                        {String(m.type).toLowerCase().replace(/_/g, " ")}
                      </Badge>
                    )}
                    {m.relatedArea && (
                      <p className="mt-1 text-xs text-muted-foreground">Related: {m.relatedArea}</p>
                    )}
                    {m.reason && (
                      <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{m.reason}</p>
                    )}
                  </>
                );
                return (
                  <li key={m.materialId ?? m.id ?? `${title}-${i}`}>
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-lg border p-4 transition-colors hover:bg-muted/40"
                      >
                        {inner}
                      </a>
                    ) : (
                      <div className="rounded-lg border p-4">{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Separator />

      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="font-medium">When you&apos;re ready</p>
            <p className="text-sm text-muted-foreground">
              {remediationRequired && attempt.remediation && !remediationComplete
                ? "Mark your study plan complete when you’ve finished the recommended work. Then you can move on to a retake if your course allows it."
                : retakesEnabled
                  ? "You can return to the assessment when you feel prepared—take your time."
                  : "Keep practicing with the steps above. Reach out to your instructor if you need more support."}
            </p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:items-end">
            {remediationRequired && attempt.remediation && !remediationComplete && (
              <CompleteRemediationButton planId={attempt.remediation.id} />
            )}
            {remediationRequired && attempt.remediation && remediationComplete && (
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Study plan completed
              </div>
            )}
            {canShowRetakeCta && (
              <Button size="lg" variant={remediationRequired ? "default" : "outline"} asChild>
                <Link href={`/student/assessments/${assessmentId}`}>Ready for Retake</Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
