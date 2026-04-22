import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { format } from "date-fns";
import {
  ArrowLeft,
  Users,
  TrendingUp,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
  Brain,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import {
  aggregateAssessmentResults,
  classifySignal,
  type Signal,
} from "@/lib/services/class-review-aggregator";
import { ClassReviewCTA } from "@/components/features/assessments/class-review-cta";

const SIGNAL_CONFIG: Record<Signal, { label: string; color: string; bgColor: string }> = {
  mastery: { label: "Confident + Correct", color: "text-success", bgColor: "bg-success/10" },
  unstable: { label: "Correct + Unsure", color: "text-warning", bgColor: "bg-warning/10" },
  misconception: { label: "Confident + Wrong", color: "text-destructive", bgColor: "bg-destructive/10" },
  knowledgeGap: { label: "Unsure + Wrong", color: "text-zinc-500", bgColor: "bg-zinc-100 dark:bg-zinc-800" },
};

export default async function AssessmentSubmissionsPage({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId, assessmentId } = await params;

  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId, course: { professorId: session.user.id } },
    select: {
      id: true,
      title: true,
      type: true,
      _count: { select: { questions: true } },
    },
  });

  if (!assessment) notFound();

  // Per-student list (kept separate: needs attempt+student identity for links
  // and ordering by submission date — aggregator is intentionally identity-free).
  const attempts = await db.assessmentAttempt.findMany({
    where: { assessmentId, status: "GRADED" },
    select: {
      id: true,
      percentage: true,
      submittedAt: true,
      student: { select: { id: true, name: true, email: true } },
      responses: {
        select: {
          isCorrect: true,
          confidence: true,
        },
      },
    },
    orderBy: { submittedAt: "desc" },
  });

  const aggregate = await aggregateAssessmentResults(assessmentId);
  const { avgScore, signals, signalPct, questionStats, totalResponses } = aggregate;
  const totalSignals = totalResponses;

  // Latest class review (if any) — only ID + createdAt + attemptCount to
  // render the status card; the /class-review page fetches the full content.
  const latestReview = await db.assessmentClassReview.findFirst({
    where: { assessmentId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      createdAt: true,
      attemptCount: true,
    },
  });

  const hasStale =
    latestReview?.status === "READY" &&
    latestReview.attemptCount < attempts.length;

  return (
    <>
      <div className="mb-2">
        <Link
          href={`/professor/courses/${courseId}/assessments/${assessmentId}`}
          className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to assessment
        </Link>
      </div>

      <PageHeader
        title={`Submissions: ${assessment.title}`}
        description={`${attempts.length} submissions · ${assessment._count.questions} questions`}
      />

      {/* Summary stats */}
      <div className="grid grid-cols-2 gap-3 mb-6 lg:grid-cols-4">
        <Card>
          <CardContent>
            <div className="flex items-center gap-2 mb-1">
              <Users className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Submissions</span>
            </div>
            <p className="text-xl font-semibold">{attempts.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Average score</span>
            </div>
            <p className="text-xl font-semibold">{avgScore != null ? `${avgScore}%` : "\u2014"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <span className="text-xs text-muted-foreground">Misconceptions</span>
            </div>
            <p className="text-xl font-semibold text-destructive">
              {totalSignals > 0 ? `${signalPct.misconception}%` : "\u2014"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle2 className="h-4 w-4 text-success" />
              <span className="text-xs text-muted-foreground">True mastery</span>
            </div>
            <p className="text-xl font-semibold text-success">
              {totalSignals > 0 ? `${signalPct.mastery}%` : "\u2014"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Class Review card — entry point to the AI-generated in-class recap */}
      <Card className="mb-6 border-primary/30 bg-primary/5">
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Class Review</p>
              {latestReview?.status === "READY" ? (
                <p className="text-xs text-muted-foreground">
                  Last generated {format(latestReview.createdAt, "MMM d, p")} from {latestReview.attemptCount} submission
                  {latestReview.attemptCount !== 1 ? "s" : ""}
                  {hasStale && (
                    <>
                      {" · "}
                      <span className="text-warning">
                        {attempts.length - latestReview.attemptCount} new since — regenerate to include
                      </span>
                    </>
                  )}
                </p>
              ) : latestReview?.status === "GENERATING" ? (
                <p className="text-xs text-muted-foreground">
                  Generation in progress…
                </p>
              ) : latestReview?.status === "FAILED" ? (
                <p className="text-xs text-destructive">
                  Last generation failed. Try again.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Turn these results into a ready-to-project class review session.
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {latestReview?.status === "READY" && (
              <Link
                href={`/professor/courses/${courseId}/assessments/${assessmentId}/class-review`}
                className="inline-flex items-center gap-1 rounded-md border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted/40"
              >
                View review
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
            <ClassReviewCTA
              courseId={courseId}
              assessmentId={assessmentId}
              hasReview={!!latestReview}
              hasAttempts={attempts.length > 0}
            />
          </div>
        </CardContent>
      </Card>

      {/* Confidence signal breakdown */}
      {totalSignals > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <Brain className="h-4 w-4" />
              Confidence signal breakdown
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {(Object.entries(signals) as [Signal, number][]).map(([key, count]) => {
                const pct = signalPct[key];
                const cfg = SIGNAL_CONFIG[key];
                return (
                  <div key={key} className="rounded-lg border p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <div className={`h-2 w-2 rounded-full ${cfg.bgColor}`} />
                      <span className="text-xs text-muted-foreground">{cfg.label}</span>
                    </div>
                    <p className={`text-lg font-semibold ${cfg.color}`}>{pct}%</p>
                    <Progress value={pct} className="mt-1.5 h-1.5" />
                    <p className="text-xs text-muted-foreground mt-1">{count} responses</p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Hardest questions */}
      {questionStats.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <HelpCircle className="h-4 w-4" />
              Question difficulty (hardest first)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {questionStats.slice(0, 10).map((q) => (
                <div
                  key={q.questionId}
                  className="flex items-center gap-3 py-2 border-b last:border-0"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate">{q.prompt}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-muted-foreground">
                        {q.accuracy}% accuracy
                      </span>
                      {q.misconceptions > 0 && (
                        <Badge variant="destructive" className="text-xs">
                          {q.misconceptions} misconception{q.misconceptions !== 1 ? "s" : ""}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="w-24 shrink-0">
                    <Progress value={q.accuracy} className="h-2" />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Student submissions */}
      <Card>
        <CardHeader>
          <CardTitle className="font-medium">All submissions</CardTitle>
        </CardHeader>
        <CardContent>
          {attempts.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No submissions yet.
            </p>
          ) : (
            <div className="space-y-2">
              {attempts.map((attempt) => {
                const studentSignals: Record<Signal, number> = { mastery: 0, unstable: 0, misconception: 0, knowledgeGap: 0 };
                for (const r of attempt.responses) {
                  studentSignals[classifySignal(r.isCorrect, r.confidence)]++;
                }
                const studentTotal = Object.values(studentSignals).reduce((s, n) => s + n, 0);
                const miscPct = studentTotal > 0 ? Math.round((studentSignals.misconception / studentTotal) * 100) : 0;

                return (
                  <Link
                    key={attempt.id}
                    href={`/professor/courses/${courseId}/assessments/${assessmentId}/submissions/${attempt.id}`}
                    className="block"
                  >
                    <div className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted/20 transition-colors">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{attempt.student.name}</p>
                        <p className="text-xs text-muted-foreground">{attempt.student.email}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {miscPct > 20 && (
                          <Badge variant="destructive" className="text-xs">
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            {miscPct}% misconceptions
                          </Badge>
                        )}
                        <div className="text-right">
                          <p className="text-sm font-semibold tabular-nums">
                            {Math.round(attempt.percentage ?? 0)}%
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {attempt.submittedAt ? format(attempt.submittedAt, "MMM d") : ""}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

