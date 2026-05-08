import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import {
  getAssignmentDetailForStudent,
  getMyGroup,
  getMySubmission,
  listPublishedQuizzesForAssignment,
} from "@/lib/services/assignments";
import { listChatHistory } from "@/lib/services/assignment-chat";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, ArrowRight, FileText, BookOpen, Clock } from "lucide-react";
import { GroupJoin } from "@/components/features/assignments/group-join";
import { SubmissionUploader } from "@/components/features/assignments/submission-uploader";
import { AssignmentChat } from "@/components/features/assignments/assignment-chat";

export default async function StudentAssignmentDetailPage({
  params,
}: {
  params: Promise<{ courseId: string; assignmentId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { courseId, assignmentId } = await params;

  let detail;
  try {
    detail = await getAssignmentDetailForStudent(assignmentId, session.user.id);
  } catch {
    notFound();
  }

  const [myGroup, submission, quizzes, chatMessages] = await Promise.all([
    detail.mode === "GROUP"
      ? getMyGroup(assignmentId, session.user.id)
      : Promise.resolve(null),
    getMySubmission(assignmentId, session.user.id),
    listPublishedQuizzesForAssignment(assignmentId, session.user.id),
    detail.chatEnabled
      ? listChatHistory(assignmentId, session.user.id)
      : Promise.resolve([]),
  ]);

  const canSubmit = detail.mode === "INDIVIDUAL" || myGroup !== null;
  const breakdown = detail.breakdown;

  return (
    <div className="space-y-6">
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="-ml-2 h-7 text-muted-foreground"
      >
        <Link href={`/student/courses/${courseId}/assignments`}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to assignments
        </Link>
      </Button>
      <PageHeader title={detail.title}>
        {detail.dueAt && (
          <Badge variant="outline" className="gap-1">
            <Clock className="h-3 w-3" />
            Due {new Date(detail.dueAt).toLocaleDateString()}
          </Badge>
        )}
      </PageHeader>

      {/* Instructions / breakdown */}
      <Card>
        <CardContent className="space-y-4 py-5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">What you need to do</h2>
          </div>

          {breakdown.state === "READY" ? (
            <div className="space-y-4">
              {breakdown.shortSummary && (
                <p className="text-sm">{breakdown.shortSummary}</p>
              )}
              {breakdown.detailedSummary && (
                <div className="rounded-md bg-muted/30 p-4 text-sm whitespace-pre-wrap">
                  {breakdown.detailedSummary}
                </div>
              )}
              {breakdown.keyTakeaways.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium mb-2">Key takeaways</h3>
                  <ul className="list-disc pl-5 space-y-1 text-sm">
                    {breakdown.keyTakeaways.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
              {breakdown.learningObjectives.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium mb-2">Learning objectives</h3>
                  <ul className="list-disc pl-5 space-y-1 text-sm">
                    {breakdown.learningObjectives.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
              {breakdown.likelyTestablePoints.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium mb-2">Be ready to discuss</h3>
                  <ul className="list-disc pl-5 space-y-1 text-sm">
                    {breakdown.likelyTestablePoints.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
              {detail.instructionsText.trim().length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                    Show professor&rsquo;s typed notes
                  </summary>
                  <div className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                    {detail.instructionsText}
                  </div>
                </details>
              )}
            </div>
          ) : breakdown.state === "PROCESSING" ? (
            <>
              <p className="text-sm text-muted-foreground">
                We&rsquo;re analyzing your professor&rsquo;s instructions file.
                Refresh the page in a moment for the full breakdown.
              </p>
              {detail.instructionsText.trim().length > 0 && (
                <div className="rounded-md bg-muted/30 p-4 text-sm whitespace-pre-wrap">
                  {detail.instructionsText}
                </div>
              )}
            </>
          ) : (
            // FAILED or NONE — show typed instructions as the source of truth.
            <>
              {breakdown.failureNote && (
                <p className="text-xs text-muted-foreground">
                  {breakdown.failureNote}
                </p>
              )}
              {detail.instructionsText.trim().length > 0 ? (
                <div className="rounded-md bg-muted/30 p-4 text-sm whitespace-pre-wrap">
                  {detail.instructionsText}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Your professor hasn&rsquo;t added instructions yet.
                </p>
              )}
            </>
          )}

          {detail.instructionsFile && (
            <div className="flex items-center gap-2 rounded-md border p-3">
              <FileText className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium truncate flex-1">
                {detail.instructionsFile.originalFileName}
              </span>
              <Button asChild size="sm" variant="outline">
                <a
                  href={detail.instructionsFile.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open file
                </a>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Group + submission */}
      {detail.mode === "GROUP" && (
        <GroupJoin
          courseId={courseId}
          assignmentId={assignmentId}
          groupCreationMode={detail.groupCreationMode}
          myGroup={myGroup}
        />
      )}

      <SubmissionUploader
        courseId={courseId}
        assignmentId={assignmentId}
        submission={submission}
        submissionsLocked={detail.submissionsLocked}
        canSubmit={canSubmit}
      />

      {/* Presentation quizzes */}
      {quizzes.length > 0 && (
        <Card>
          <CardContent className="space-y-3 py-4">
            <h3 className="text-sm font-semibold">Presentation quizzes</h3>
            <p className="text-xs text-muted-foreground">
              Take these after each team presents.
            </p>
            <div className="space-y-2">
              {quizzes.map((q) => (
                <Link
                  key={q.id}
                  href={`/student/assessments/${q.id}`}
                  className="flex items-center justify-between gap-2 rounded-md border bg-background p-3 transition-colors hover:border-primary"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{q.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {q.questionCount} questions
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Chat */}
      {detail.chatEnabled && (
        <AssignmentChat
          courseId={courseId}
          assignmentId={assignmentId}
          initialMessages={chatMessages}
        />
      )}
    </div>
  );
}
