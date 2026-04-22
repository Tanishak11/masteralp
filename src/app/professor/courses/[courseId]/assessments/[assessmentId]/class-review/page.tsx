import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowLeft, Clock, Users, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ClassReviewView,
  type ClassReviewContent,
} from "@/components/features/assessments/class-review-view";
import { ClassReviewCTA } from "@/components/features/assessments/class-review-cta";
import { PrintButton } from "./print-button";
import "./print.css";

export default async function ClassReviewPage({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId, assessmentId } = await params;

  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId, course: { professorId: session.user.id } },
    select: { id: true, title: true },
  });
  if (!assessment) notFound();

  const review = await db.assessmentClassReview.findFirst({
    where: { assessmentId },
    orderBy: { createdAt: "desc" },
  });

  // Count current graded attempts to surface a staleness warning.
  const currentGraded = await db.assessmentAttempt.count({
    where: { assessmentId, status: "GRADED" },
  });

  if (!review) {
    return (
      <>
        <div className="mb-2 print-hide">
          <Link
            href={`/professor/courses/${courseId}/assessments/${assessmentId}/submissions`}
            className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to submissions
          </Link>
        </div>
        <PageHeader
          title="Class Review"
          description={assessment.title}
        />
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm text-muted-foreground mb-4">
              No class review yet. Generate one from the submissions page.
            </p>
            <ClassReviewCTA
              courseId={courseId}
              assessmentId={assessmentId}
              hasReview={false}
              hasAttempts={currentGraded > 0}
            />
          </CardContent>
        </Card>
      </>
    );
  }

  const isStale = review.status === "READY" && review.attemptCount < currentGraded;
  const content = (review.content ?? {}) as ClassReviewContent;

  return (
    <>
      <div className="mb-2 print-hide">
        <Link
          href={`/professor/courses/${courseId}/assessments/${assessmentId}/submissions`}
          className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to submissions
        </Link>
      </div>

      <PageHeader
        title="Class Review"
        description={assessment.title}
      >
        <PrintButton />
        <ClassReviewCTA
          courseId={courseId}
          assessmentId={assessmentId}
          hasReview={true}
          hasAttempts={currentGraded > 0}
        />
      </PageHeader>

      {/* Meta strip */}
      <div className="flex flex-wrap items-center gap-3 mb-6 text-xs text-muted-foreground print-hide">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3" />
          Generated {format(review.createdAt, "MMM d, yyyy 'at' p")}
        </span>
        <span className="inline-flex items-center gap-1">
          <Users className="h-3 w-3" />
          {review.attemptCount} submission{review.attemptCount !== 1 ? "s" : ""}
        </span>
        {review.model && <Badge variant="outline">{review.model}</Badge>}
        {review.status === "GENERATING" && (
          <Badge variant="secondary">Generating…</Badge>
        )}
      </div>

      {isStale && (
        <Card className="mb-6 border-warning/40 bg-warning/5 print-hide">
          <CardContent className="flex items-center gap-2 py-3 text-sm">
            <AlertTriangle className="h-4 w-4 text-warning" />
            <span>
              {currentGraded - review.attemptCount} new submission
              {currentGraded - review.attemptCount !== 1 ? "s" : ""} since this
              review was generated — regenerate to include them.
            </span>
          </CardContent>
        </Card>
      )}

      {review.status === "FAILED" ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="py-6">
            <p className="text-sm font-medium text-destructive mb-1">
              Generation failed
            </p>
            <p className="text-sm text-muted-foreground">
              {review.errorMessage || "Unknown error."}
            </p>
          </CardContent>
        </Card>
      ) : review.status === "GENERATING" ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Generation in progress — this page will update after it finishes.
          </CardContent>
        </Card>
      ) : (
        <div className="class-review-print-root">
          <ClassReviewView content={content} />
        </div>
      )}
    </>
  );
}
