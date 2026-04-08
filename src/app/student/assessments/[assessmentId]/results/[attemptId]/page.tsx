import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2,
  XCircle,
  TrendingDown,
  TrendingUp,
  BookOpen,
  AlertTriangle,
  Brain,
  HelpCircle,
  Shield,
} from "lucide-react";
import Link from "next/link";
import { classifySignal, CONFIDENCE_LABELS } from "@/lib/types/mastery";
import type { ConfidenceLevel } from "@/generated/prisma/enums";

interface TagPerf {
  id: string;
  name: string;
  correct: number;
  total: number;
  percentage: number;
}

const SIGNAL_CONFIG = {
  MASTERY: { label: "Mastery", icon: Shield, color: "text-green-600", bg: "bg-green-50" },
  UNSTABLE: { label: "Unstable", icon: HelpCircle, color: "text-yellow-600", bg: "bg-yellow-50" },
  MISCONCEPTION: { label: "Misconception", icon: AlertTriangle, color: "text-red-600", bg: "bg-red-50" },
  KNOWLEDGE_GAP: { label: "Knowledge Gap", icon: Brain, color: "text-zinc-500", bg: "bg-zinc-50 dark:bg-zinc-900" },
};

export default async function ResultsPage({
  params,
}: {
  params: Promise<{ assessmentId: string; attemptId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { attemptId, assessmentId } = await params;

  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId, studentId: session.user.id },
    include: {
      assessment: { select: { title: true, type: true, courseId: true } },
      responses: {
        include: {
          question: {
            select: {
              id: true,
              prompt: true,
              type: true,
              points: true,
              explanation: true,
              options: true,
              answerKey: true,
            },
          },
        },
        orderBy: { question: { sortOrder: "asc" } },
      },
      diagnostic: true,
    },
  });

  if (!attempt) redirect("/student/dashboard");

  const scoreColor =
    (attempt.percentage || 0) >= 80
      ? "text-green-600"
      : (attempt.percentage || 0) >= 60
      ? "text-amber-600"
      : "text-red-600";

  const weakTopics = (attempt.diagnostic?.weakTopics as unknown as TagPerf[]) || [];
  const weakConcepts = (attempt.diagnostic?.weakConcepts as unknown as TagPerf[]) || [];
  const strongAreas = (attempt.diagnostic?.strongAreas as unknown as TagPerf[]) || [];
  const signals = (attempt.diagnostic?.signals as unknown as Array<{ type: string; prompt?: string }>) || [];

  const signalCounts = { MASTERY: 0, UNSTABLE: 0, MISCONCEPTION: 0, KNOWLEDGE_GAP: 0 };
  for (const r of attempt.responses) {
    const signal = classifySignal(r.isCorrect ?? false, r.confidence as ConfidenceLevel | null);
    signalCounts[signal]++;
  }

  const misconceptionResponses = attempt.responses.filter((r) => {
    const signal = classifySignal(r.isCorrect ?? false, r.confidence as ConfidenceLevel | null);
    return signal === "MISCONCEPTION";
  });

  const unstableResponses = attempt.responses.filter((r) => {
    const signal = classifySignal(r.isCorrect ?? false, r.confidence as ConfidenceLevel | null);
    return signal === "UNSTABLE";
  });

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <Link
          href="/student/dashboard"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          &larr; Back to dashboard
        </Link>
      </div>

      <Card className="overflow-hidden">
        <div className={`h-1 ${
          (attempt.percentage || 0) >= 80 ? "bg-gradient-to-r from-success via-success/60 to-transparent"
          : (attempt.percentage || 0) >= 60 ? "bg-gradient-to-r from-warning via-warning/60 to-transparent"
          : "bg-gradient-to-r from-destructive via-destructive/60 to-transparent"
        }`} />
        <CardContent className="pt-8 pb-8 text-center">
          <p className="text-sm font-medium text-muted-foreground mb-3">
            {attempt.assessment.title}
          </p>
          <div className={`text-5xl font-bold mb-1 tracking-tight tabular-nums ${scoreColor}`}>
            {attempt.percentage != null
              ? `${Math.round(attempt.percentage)}%`
              : "\u2014"}
          </div>
          <p className="text-sm text-muted-foreground">
            {attempt.totalScore} / {attempt.maxPossible} points
          </p>
          <div className="flex items-center justify-center gap-4 mt-4 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-success" />
              {attempt.responses.filter((r) => r.isCorrect).length} correct
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-destructive" />
              {attempt.responses.filter((r) => !r.isCorrect).length} incorrect
            </span>
            {attempt.duration && (
              <span>
                {Math.floor(attempt.duration / 60)}m {attempt.duration % 60}s
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Confidence signal breakdown */}
      <h2 className="text-lg font-semibold mb-4">Understanding Signals</h2>
      <div className="grid grid-cols-2 gap-3 mb-6 lg:grid-cols-4">
        {(Object.entries(SIGNAL_CONFIG) as [keyof typeof SIGNAL_CONFIG, typeof SIGNAL_CONFIG[keyof typeof SIGNAL_CONFIG]][]).map(
          ([key, config]) => {
            const Icon = config.icon;
            const count = signalCounts[key];
            const pct = attempt.responses.length > 0
              ? Math.round((count / attempt.responses.length) * 100)
              : 0;
            return (
              <Card key={key} className="overflow-hidden">
                <CardContent className="py-4">
                  <div className="flex items-center gap-2 mb-1">
                    <div className={`flex h-6 w-6 items-center justify-center rounded ${config.bg}`}>
                      <Icon className={`h-3.5 w-3.5 ${config.color}`} />
                    </div>
                    <span className="text-xs text-muted-foreground">{config.label}</span>
                  </div>
                  <p className={`text-xl font-semibold ${config.color}`}>{pct}%</p>
                  <p className="text-xs text-muted-foreground">{count} response{count !== 1 ? "s" : ""}</p>
                </CardContent>
              </Card>
            );
          }
        )}
      </div>

      {misconceptionResponses.length > 0 && (
        <Card className="mb-4 border-red-200 bg-red-50/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2 text-red-700">
              <AlertTriangle className="h-4 w-4" />
              Misconceptions detected ({misconceptionResponses.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-red-700/80 mb-3">
              You answered these confidently but got them wrong. This usually indicates a misunderstanding
              of the underlying concept — not just a careless mistake.
            </p>
            {misconceptionResponses.map((r) => (
              <div key={r.id} className="text-sm bg-white rounded-lg p-3 border border-red-100">
                <span className="font-medium">Q{attempt.responses.indexOf(r) + 1}:</span>{" "}
                {r.question.prompt?.slice(0, 120)}{(r.question.prompt?.length ?? 0) > 120 ? "…" : ""}
                {r.question.explanation && (
                  <p className="mt-1.5 text-muted-foreground text-xs">{r.question.explanation}</p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {unstableResponses.length > 0 && (
        <Card className="mb-6 border-yellow-200 bg-yellow-50/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2 text-yellow-700">
              <HelpCircle className="h-4 w-4" />
              Lucky guesses? ({unstableResponses.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-yellow-700/80 mb-3">
              You got these right but weren&apos;t confident. Worth reviewing to solidify your understanding.
            </p>
            {unstableResponses.slice(0, 5).map((r) => (
              <div key={r.id} className="text-sm bg-white rounded-lg p-3 border border-yellow-100">
                <span className="font-medium">Q{attempt.responses.indexOf(r) + 1}:</span>{" "}
                {r.question.prompt?.slice(0, 120)}{(r.question.prompt?.length ?? 0) > 120 ? "…" : ""}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {attempt.diagnostic && (
        <>
          <h2 className="text-lg font-semibold mb-4">Diagnostic Summary</h2>

          {attempt.diagnostic.summary && (
            <Card className="mb-4">
              <CardContent className="py-4">
                <p className="text-sm leading-relaxed">
                  {attempt.diagnostic.summary}
                </p>
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {weakTopics.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-medium flex items-center gap-2">
                    <TrendingDown className="h-4 w-4 text-red-500" />
                    Areas to Improve
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {weakTopics.map((topic) => (
                    <div key={topic.id}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span>{topic.name}</span>
                        <span className="text-muted-foreground">
                          {topic.correct}/{topic.total} ({Math.round(topic.percentage)}%)
                        </span>
                      </div>
                      <Progress value={topic.percentage} className="h-1.5" />
                    </div>
                  ))}
                  {weakConcepts.map((concept) => (
                    <div key={concept.id}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span>{concept.name}</span>
                        <span className="text-muted-foreground">
                          {concept.correct}/{concept.total} ({Math.round(concept.percentage)}%)
                        </span>
                      </div>
                      <Progress value={concept.percentage} className="h-1.5" />
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {strongAreas.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-medium flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-green-500" />
                    Strong Areas
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {strongAreas.map((area, i) => (
                    <div key={i}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span>{area.name}</span>
                        <span className="text-green-600">
                          {area.correct}/{area.total} ({Math.round(area.percentage)}%)
                        </span>
                      </div>
                      <Progress value={area.percentage} className="h-1.5" />
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>

          {signals.length > 0 && (
            <Card className="mb-6">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-medium flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Insights
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {signals.map((s, i) => (
                    <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                      <span className="text-amber-500 mt-0.5">&bull;</span>
                      {s.type === "HIGH_CONFIDENCE_INCORRECT" && (
                        <span>
                          You were confident but incorrect on &ldquo;{s.prompt}...&rdquo; — this may indicate a misconception.
                        </span>
                      )}
                      {s.type === "LOW_CONFIDENCE_CORRECT" && (
                        <span>
                          You were unsure but correct on &ldquo;{s.prompt}...&rdquo; — worth reviewing to solidify understanding.
                        </span>
                      )}
                      {s.type === "RUSHED_INCORRECT" && (
                        <span>
                          A very quick, incorrect answer suggests you may have guessed.
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <div className="flex gap-3 mb-8">
            <Button asChild>
              <Link
                href={`/student/assessments/${assessmentId}/study-plan/${attemptId}`}
              >
                <BookOpen className="mr-2 h-4 w-4" />
                View Study Plan
              </Link>
            </Button>
          </div>
        </>
      )}

      <Separator className="my-6" />

      <h2 className="text-lg font-semibold mb-4">Question Review</h2>

      <div className="space-y-4">
        {attempt.responses.map((response, index) => {
          const signal = classifySignal(
            response.isCorrect ?? false,
            response.confidence as ConfidenceLevel | null
          );
          const signalInfo = SIGNAL_CONFIG[signal];
          const SignalIcon = signalInfo.icon;

          return (
            <Card key={response.id}>
              <CardContent className="py-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5">
                    {response.isCorrect ? (
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                    ) : (
                      <XCircle className="h-5 w-5 text-red-500" />
                    )}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-medium">Q{index + 1}</span>
                      <Badge variant="outline" className="text-xs">
                        {response.awardedPoints}/{response.question.points} pts
                      </Badge>
                      {response.confidence && (
                        <Badge variant="secondary" className="text-xs">
                          {CONFIDENCE_LABELS[response.confidence as ConfidenceLevel] ?? response.confidence.toLowerCase()} confidence
                        </Badge>
                      )}
                      <Badge variant="outline" className={`text-xs ${signalInfo.color}`}>
                        <SignalIcon className="mr-1 h-3 w-3" />
                        {signalInfo.label}
                      </Badge>
                    </div>
                    <p className="text-sm mb-2">{response.question.prompt}</p>
                    {response.question.explanation && (
                      <p className="text-sm text-muted-foreground bg-zinc-50 dark:bg-zinc-900 rounded-lg p-3 mt-2">
                        {response.question.explanation}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
