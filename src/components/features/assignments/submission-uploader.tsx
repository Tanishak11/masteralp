"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Upload, FileText, Lock, RefreshCw, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import type { SubmissionSummary } from "@/lib/types/assignments";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SubmissionUploader({
  courseId,
  assignmentId,
  submission,
  submissionsLocked,
  canSubmit,
}: {
  courseId: string;
  assignmentId: string;
  submission: SubmissionSummary | null;
  submissionsLocked: boolean;
  /** False if a group assignment and the student isn't in a group yet. */
  canSubmit: boolean;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf") {
      toast.error("Submissions must be PDF");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(
        `/api/student/courses/${courseId}/assignments/${assignmentId}/submission`,
        {
          method: "POST",
          body: formData,
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      toast.success("Submission uploaded");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (!canSubmit && !submission) {
    return (
      <Card>
        <CardContent className="py-4 text-sm text-muted-foreground">
          Join a group above before uploading your submission.
        </CardContent>
      </Card>
    );
  }

  const file = submission?.files[0];
  const fileReady =
    file?.processingStatus === "READY" && file.analysisStatus === "COMPLETED";

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Submission</h3>
          {submissionsLocked && (
            <Badge variant="outline" className="gap-1 text-warning border-warning/60">
              <Lock className="h-3 w-3" />
              Locked
            </Badge>
          )}
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleUpload}
          className="hidden"
        />

        {!submission || !file ? (
          <div className="rounded-md border border-dashed p-6 text-center">
            <FileText className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            <p className="text-sm">
              Upload your team&rsquo;s slide deck as a PDF (export from
              PowerPoint or Google Slides).
            </p>
            <Button
              type="button"
              className="mt-3"
              disabled={uploading || submissionsLocked}
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              {uploading ? "Uploading..." : "Upload PDF"}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-md border bg-muted/20 p-3">
              <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">
                  {file.originalFileName}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatBytes(file.fileSize)} ·{" "}
                  {fileReady ? (
                    <span className="inline-flex items-center gap-1 text-success">
                      <CheckCircle2 className="h-3 w-3" />
                      Submitted
                    </span>
                  ) : (
                    "Processing..."
                  )}
                </p>
                {submission.group && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Submitted by {submission.submitter.name} for{" "}
                    {submission.group.name}
                  </p>
                )}
              </div>
            </div>
            {!submissionsLocked && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                <RefreshCw className="h-4 w-4" />
                {uploading ? "Uploading..." : "Replace file"}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
