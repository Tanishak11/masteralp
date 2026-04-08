"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Clock,
  HelpCircle,
  Loader2,
  Play,
  BarChart3,
  BookOpen,
  RefreshCcw,
  AlertCircle,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

interface Assessment {
  id: string;
  title: string;
  type: string;
  instructions: string | null;
  timeLimit: number | null;
  closesAt: string | null;
  totalPoints: number;
  _count: { questions: number };
  course: { title: string; code: string };
  policy: {
    retakesEnabled: boolean;
    remediationRequired: boolean;
    retakeEligibilityThreshold: number | null;
  } | null;
}

interface PastAttempt {
  id: string;
  status: string;
  percentage: number | null;
  totalScore: number | null;
  maxPossible: number | null;
  submittedAt: string | null;
  attemptType: string;
}

export default function StudentAssessmentPage() {
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const router = useRouter();
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [attempts, setAttempts] = useState<PastAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [starting, setStarting] = useState(false);
  const [requestingRetake, setRequestingRetake] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/api/student/assessments/${assessmentId}`);
      if (!res.ok) throw new Error("Failed to load");
      const data = await res.json();
      setAssessment(data.assessment);
      setAttempts(data.attempts || []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [assessmentId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleStart() {
    setStarting(true);
    const res = await fetch("/api/attempts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assessmentId }),
    });

    if (res.ok) {
      const { attempt } = await res.json();
      router.push(`/student/assessments/${assessmentId}/take/${attempt.id}`);
    }
    setStarting(false);
  }

  async function handleRequestRetake(attemptId: string) {
    setRequestingRetake(true);
    try {
      const res = await fetch("/api/retakes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to request retake");
      }
      toast.success("Retake requested! Your professor will review it.");
      load();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to request retake";
      toast.error(message);
    } finally {
      setRequestingRetake(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto mt-8 space-y-6">
        <Card>
          <CardHeader className="text-center pb-2">
            <Skeleton className="h-4 w-40 mx-auto mb-2" />
            <Skeleton className="h-8 w-64 mx-auto" />
            <Skeleton className="h-5 w-16 mx-auto mt-2" />
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-center gap-8">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Separator />
            <Skeleton className="h-12 w-48 mx-auto" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error || !assessment) {
    return (
      <div className="max-w-md mx-auto mt-16 text-center space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 mx-auto">
          <AlertCircle className="h-6 w-6 text-destructive" />
        </div>
        <h2 className="text-lg font-semibold">Unable to load assessment</h2>
        <p className="text-sm text-muted-foreground">
          Something went wrong while loading this assessment. Please try again.
        </p>
        <Button variant="outline" onClick={load}>
          <RefreshCcw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }

  const isClosed = assessment.closesAt ? new Date(assessment.closesAt) < new Date() : false;
  const gradedAttempts = attempts.filter((a) => a.status === "GRADED");
  const hasOriginalGraded = gradedAttempts.some((a) => a.attemptType === "ORIGINAL");
  const canRetake =
    assessment.policy?.retakesEnabled &&
    hasOriginalGraded &&
    gradedAttempts.some((a) => {
      if (!assessment.policy?.retakeEligibilityThreshold) return true;
      return (a.percentage || 0) < assessment.policy.retakeEligibilityThreshold;
    });

  return (
    <div className="max-w-2xl mx-auto mt-8 space-y-6">
      <Card>
        <CardHeader className="text-center pb-2">
          <p className="text-sm text-muted-foreground mb-2">
            {assessment.course.code} · {assessment.course.title}
          </p>
          <CardTitle className="text-2xl">{assessment.title}</CardTitle>
          <Badge variant="outline" className="mx-auto mt-2">
            {assessment.type.toLowerCase()}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-center gap-8 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <HelpCircle className="h-4 w-4" />
              {assessment._count.questions} questions
            </span>
            <span>{assessment.totalPoints} points</span>
            {assessment.timeLimit && (
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4" />
                {assessment.timeLimit} minutes
              </span>
            )}
          </div>

          {assessment.closesAt && (
            <p className={`text-center text-sm ${isClosed ? "text-destructive font-medium" : "text-muted-foreground"}`}>
              {isClosed
                ? "This assessment has closed."
                : `Closes ${new Date(assessment.closesAt).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}`}
            </p>
          )}

          {assessment.instructions && (
            <>
              <Separator />
              <div>
                <h3 className="text-sm font-medium mb-2">Instructions</h3>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  {assessment.instructions}
                </p>
              </div>
            </>
          )}

          {gradedAttempts.length === 0 && (
            <>
              <Separator />
              <div className="text-center">
                <Button size="lg" onClick={handleStart} disabled={starting || isClosed} className="h-12 px-8">
                  {starting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="mr-2 h-4 w-4" />
                  )}
                  Begin Assessment
                </Button>
                <p className="text-xs text-muted-foreground mt-3">
                  Once you begin, the timer will start if applicable.
                </p>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {gradedAttempts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium">Your Results</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {gradedAttempts.map((attempt) => (
              <div
                key={attempt.id}
                className="flex items-center justify-between py-3 border-b last:border-0"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`text-lg font-bold ${
                      (attempt.percentage || 0) >= 80
                        ? "text-green-600"
                        : (attempt.percentage || 0) >= 60
                        ? "text-amber-600"
                        : "text-red-600"
                    }`}
                  >
                    {attempt.percentage != null ? `${Math.round(attempt.percentage)}%` : "—"}
                  </div>
                  <div>
                    <p className="text-sm font-medium">
                      {attempt.attemptType === "RETAKE" ? "Retake" : "Original attempt"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {attempt.totalScore}/{attempt.maxPossible} points
                      {attempt.submittedAt && ` · ${new Date(attempt.submittedAt).toLocaleDateString()}`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/student/assessments/${assessmentId}/results/${attempt.id}`}>
                    <Button variant="outline" size="sm">
                      <BarChart3 className="mr-1.5 h-3.5 w-3.5" />
                      Results
                    </Button>
                  </Link>
                  <Link href={`/student/assessments/${assessmentId}/study-plan/${attempt.id}`}>
                    <Button variant="ghost" size="sm">
                      <BookOpen className="mr-1.5 h-3.5 w-3.5" />
                      Study Plan
                    </Button>
                  </Link>
                </div>
              </div>
            ))}

            {canRetake && (
              <>
                <Separator />
                <div className="pt-2">
                  <Button
                    onClick={() => handleRequestRetake(gradedAttempts[0].id)}
                    disabled={requestingRetake}
                    variant="outline"
                    className="w-full"
                  >
                    {requestingRetake ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCcw className="mr-2 h-4 w-4" />
                    )}
                    Request Retake
                  </Button>
                  <p className="text-xs text-muted-foreground text-center mt-2">
                    {assessment.policy?.remediationRequired
                      ? "Complete your study plan first, then request a retake for professor review."
                      : "Your professor will review and approve the retake."}
                  </p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
