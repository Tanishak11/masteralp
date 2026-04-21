import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft } from "lucide-react";
import { format } from "date-fns";
import { getStorage } from "@/lib/storage";
import { GradingResponseRow } from "@/components/features/attempts/grading-response-row";
import type { LongAnswerPayload } from "@/lib/types/attempt-response";

// Per-attempt grading detail page.
//
// Displays every response for a single student's attempt. For long-answer
// questions with a handwritten-photo attached, shows the photo + the AI
// vision grader's score and transcript, with Approve / Override controls
// wired to the grade PATCH endpoint.
//
// Signed-read URLs are generated server-side and passed to the client
// component so the bucket can stay private (1 hour expiry — plenty for
// a grading session).

const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

export default async function AttemptGradingPage({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string; attemptId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId, assessmentId, attemptId } = await params;

  const attempt = await db.assessmentAttempt.findFirst({
    where: {
      id: attemptId,
      assessmentId,
      assessment: { courseId, course: { professorId: session.user.id } },
    },
    include: {
      student: { select: { id: true, name: true, email: true } },
      assessment: { select: { title: true } },
      responses: {
        include: {
          question: {
            select: {
              id: true,
              prompt: true,
              points: true,
              type: true,
              sortOrder: true,
            },
          },
        },
        orderBy: { question: { sortOrder: "asc" } },
      },
    },
  });

  if (!attempt) notFound();

  // Pre-sign every photo URL server-side so the private bucket doesn't leak.
  const storage = getStorage();
  const signedPhotoUrls = new Map<string, string>();
  for (const r of attempt.responses) {
    const ans = r.answer as LongAnswerPayload | null;
    if (ans?.photoStoragePath) {
      try {
        const url = await storage.getSignedUrl(
          ans.photoStoragePath,
          SIGNED_URL_TTL_SECONDS
        );
        signedPhotoUrls.set(r.id, url);
      } catch {
        // Leave unset — row will show "AI could not grade" fallback.
      }
    }
  }

  let bulkUrl: string | null = null;
  if (attempt.bulkSubmissionPath) {
    bulkUrl = await storage
      .getSignedUrl(attempt.bulkSubmissionPath, SIGNED_URL_TTL_SECONDS)
      .catch(() => null);
  }

  const totalAwarded = attempt.responses.reduce(
    (s, r) => s + (r.awardedPoints ?? 0),
    0
  );
  const maxPossible = attempt.responses.reduce(
    (s, r) => s + (r.question.points ?? 0),
    0
  );
  const pct = maxPossible > 0 ? Math.round((totalAwarded / maxPossible) * 100) : 0;

  return (
    <>
      <div className="mb-2">
        <Link
          href={`/professor/courses/${courseId}/assessments/${assessmentId}/submissions`}
          className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to submissions
        </Link>
      </div>

      <PageHeader
        title={attempt.student.name ?? attempt.student.email}
        description={`${attempt.assessment.title} · submitted ${attempt.submittedAt ? format(attempt.submittedAt, "MMM d, yyyy 'at' h:mm a") : "—"}`}
      >
        <div className="text-right">
          <p className="text-2xl font-bold tabular-nums">{pct}%</p>
          <p className="text-xs text-muted-foreground">
            {totalAwarded}/{maxPossible} pts
          </p>
        </div>
      </PageHeader>

      {/* Bulk submission viewer */}
      {bulkUrl && (
        <Card className="mb-6">
          <CardContent className="p-0 overflow-hidden rounded-lg">
            <div className="flex items-center justify-between border-b px-4 py-2 bg-muted/30">
              <p className="text-sm font-medium">
                Full submission{" "}
                <Badge variant="outline" className="ml-2 text-[10px]">
                  manual grade
                </Badge>
              </p>
              <a
                href={bulkUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-primary underline"
              >
                Open in new tab
              </a>
            </div>
            {attempt.bulkSubmissionMimeType === "application/pdf" ? (
              <iframe
                src={bulkUrl}
                title="Bulk submission"
                className="w-full h-[600px] border-0"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={bulkUrl} alt="Bulk submission" className="w-full h-auto" />
            )}
          </CardContent>
        </Card>
      )}

      <div className="space-y-4">
        {attempt.responses.map((r) => {
          const ans = r.answer as LongAnswerPayload | null;
          let aiExp: {
            rationale: string;
            rubricChecklist?: Array<{ criterion: string; met: boolean; note: string }>;
            illegible?: boolean;
          } | null = null;
          if (r.aiExplanation) {
            try {
              aiExp = JSON.parse(r.aiExplanation);
            } catch {
              aiExp = { rationale: r.aiExplanation };
            }
          }

          return (
            <GradingResponseRow
              key={r.id}
              attemptId={attemptId}
              responseId={r.id}
              questionPrompt={r.question.prompt}
              questionType={r.question.type}
              questionPoints={r.question.points}
              typedText={typeof ans?.text === "string" ? ans.text : null}
              photoSignedUrl={signedPhotoUrls.get(r.id) ?? null}
              photoMimeType={ans?.photoMimeType ?? null}
              photoTranscript={ans?.photoTranscript ?? null}
              aiScore={r.aiScore}
              aiScoreConfidence={r.aiScoreConfidence}
              aiExplanation={aiExp}
              awardedPoints={r.awardedPoints}
              manualOverride={r.manualOverride}
            />
          );
        })}
      </div>
    </>
  );
}
