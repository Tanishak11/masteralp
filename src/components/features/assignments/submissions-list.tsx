"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FileText, Sparkles, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import type { SubmissionSummary } from "@/lib/types/assignments";

type Tab = "submitted" | "missing";

export function SubmissionsList({
  courseId,
  assignmentId,
  submissions,
  missingGroups,
  missingStudents,
  mode,
}: {
  courseId: string;
  assignmentId: string;
  submissions: SubmissionSummary[];
  missingGroups: { id: string; name: string }[];
  missingStudents: { id: string; name: string }[];
  mode: "GROUP" | "INDIVIDUAL";
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("submitted");
  const [generatingFor, setGeneratingFor] = useState<string | null>(null);

  const missingCount =
    mode === "GROUP" ? missingGroups.length : missingStudents.length;

  async function handleGenerate(submissionId: string) {
    setGeneratingFor(submissionId);
    try {
      const res = await fetch(
        `/api/professor/courses/${courseId}/assignments/${assignmentId}/submissions/${submissionId}/generate-quiz`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      toast.success("Quiz draft created — review and publish");
      router.push(
        `/professor/courses/${courseId}/assessments/${data.assessmentId}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setGeneratingFor(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b">
        <TabBtn
          active={tab === "submitted"}
          onClick={() => setTab("submitted")}
          label={`Submitted (${submissions.length})`}
        />
        <TabBtn
          active={tab === "missing"}
          onClick={() => setTab("missing")}
          label={`Missing (${missingCount})`}
        />
      </div>

      {tab === "submitted" ? (
        submissions.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center">
              <FileText className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
              <p className="text-sm">No submissions yet.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {submissions.map((s) => {
              const file = s.files[0];
              const fileReady =
                file?.processingStatus === "READY" &&
                file?.analysisStatus === "COMPLETED";
              const fileFailed =
                file?.processingStatus === "FAILED" ||
                file?.analysisStatus === "FAILED";
              return (
                <Card key={s.id}>
                  <CardContent className="py-4">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-semibold">
                            {s.group?.name ?? s.submitter.name}
                          </h3>
                          {s.group && (
                            <span className="text-xs text-muted-foreground">
                              uploaded by {s.submitter.name}
                            </span>
                          )}
                        </div>
                        {file ? (
                          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                            <FileText className="h-3.5 w-3.5" />
                            {file.downloadUrl ? (
                              <a
                                href={file.downloadUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="truncate font-medium text-primary underline-offset-4 hover:underline"
                              >
                                {file.originalFileName}
                              </a>
                            ) : (
                              <span className="truncate" title="File link unavailable — re-upload may be needed">
                                {file.originalFileName}
                              </span>
                            )}
                            <span>·</span>
                            <span>
                              {fileReady
                                ? "Ready"
                                : fileFailed
                                  ? "Processing failed"
                                  : "Processing..."}
                            </span>
                            <span>·</span>
                            <span>
                              {new Date(s.submittedAt).toLocaleString()}
                            </span>
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-muted-foreground">
                            No file attached
                          </p>
                        )}
                        {s.generatedQuizzes.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {s.generatedQuizzes.map((q) => (
                              <Link
                                key={q.id}
                                href={`/professor/courses/${courseId}/assessments/${q.id}`}
                              >
                                <Badge
                                  variant={
                                    q.status === "PUBLISHED"
                                      ? "default"
                                      : "outline"
                                  }
                                  className="cursor-pointer"
                                >
                                  {q.title} · {q.status.toLowerCase()}
                                  <ArrowRight className="ml-1 h-3 w-3" />
                                </Badge>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleGenerate(s.id)}
                        disabled={generatingFor === s.id || !fileReady}
                        title={
                          !fileReady
                            ? "File still processing"
                            : "Generate a draft quiz from this submission"
                        }
                      >
                        <Sparkles className="h-4 w-4" />
                        {generatingFor === s.id
                          ? "Generating..."
                          : "Generate quiz"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )
      ) : missingCount === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm">Everyone has submitted.</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-4 space-y-1.5">
            {(mode === "GROUP" ? missingGroups : missingStudents).map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 py-1"
              >
                <span className="text-sm">{m.name}</span>
                <Badge variant="outline" className="text-[10px]">
                  Missing
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
        active
          ? "border-primary text-primary"
          : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}
