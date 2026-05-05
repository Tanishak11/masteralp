"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Upload, FileText, X, Trash2 } from "lucide-react";
import { toast } from "sonner";

type AssignmentForEdit = {
  id: string;
  courseId: string;
  title: string;
  instructionsText: string;
  dueAt: string | null;
  status: "DRAFT" | "PUBLISHED";
  mode: "GROUP" | "INDIVIDUAL";
  groupCreationMode:
    | "PROFESSOR_CREATED"
    | "SELF_ASSIGN"
    | "AUTO_GENERATED"
    | null;
  maxGroupSize: number | null;
  submissionsLocked: boolean;
  chatEnabled: boolean;
  instructionMaterialVisibleToStudents: boolean;
  instructionsMaterial: {
    id: string;
    title: string;
    originalFileName: string;
    fileSize: number;
    processingStatus: string;
    analysisStatus: string;
    insight: { shortSummary: string | null } | null;
  } | null;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EditAssignmentForm({
  assignment,
}: {
  assignment: AssignmentForEdit;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(assignment.title);
  const [instructionsText, setInstructionsText] = useState(
    assignment.instructionsText
  );
  const [dueAt, setDueAt] = useState(
    assignment.dueAt
      ? new Date(assignment.dueAt).toISOString().slice(0, 16)
      : ""
  );
  const [mode, setMode] = useState(assignment.mode);
  const [groupMode, setGroupMode] = useState(
    assignment.groupCreationMode ?? "PROFESSOR_CREATED"
  );
  const [maxGroupSize, setMaxGroupSize] = useState(assignment.maxGroupSize ?? 6);
  const [chatEnabled, setChatEnabled] = useState(assignment.chatEnabled);
  const [submissionsLocked, setSubmissionsLocked] = useState(
    assignment.submissionsLocked
  );
  const [pdfVisible, setPdfVisible] = useState(
    assignment.instructionMaterialVisibleToStudents
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const apiBase = `/api/professor/courses/${assignment.courseId}/assignments/${assignment.id}`;

  async function patch(body: Record<string, unknown>, successMessage?: string) {
    setSaving(true);
    try {
      const res = await fetch(apiBase, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      if (successMessage) toast.success(successMessage);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await patch(
      {
        title: title.trim(),
        instructionsText,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        mode,
        groupCreationMode: mode === "GROUP" ? groupMode : null,
        maxGroupSize: mode === "GROUP" ? maxGroupSize : null,
        chatEnabled,
        instructionMaterialVisibleToStudents: pdfVisible,
      },
      "Assignment updated"
    );
  }

  async function handlePublishToggle() {
    await patch(
      { status: assignment.status === "DRAFT" ? "PUBLISHED" : "DRAFT" },
      assignment.status === "DRAFT"
        ? "Published — students can now see this"
        : "Unpublished — hidden from students"
    );
  }

  async function handleLockToggle(next: boolean) {
    setSubmissionsLocked(next);
    setSaving(true);
    try {
      const res = await fetch(`${apiBase}/lock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locked: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      toast.success(next ? "Submissions locked" : "Submissions unlocked");
      router.refresh();
    } catch (err) {
      // revert
      setSubmissionsLocked(!next);
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`${apiBase}/instructions-file`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      toast.success(
        "File uploaded — analysis will appear here once processing finishes."
      );
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleFileDelete() {
    if (!confirm("Remove the instructions file?")) return;
    try {
      const res = await fetch(`${apiBase}/instructions-file`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Delete failed");
      }
      toast.success("Instructions file removed");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleDelete() {
    if (!confirm("Delete this assignment? This cannot be undone.")) return;
    try {
      const res = await fetch(apiBase, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Delete failed");
      }
      toast.success("Assignment deleted");
      router.push(`/professor/courses/${assignment.courseId}/assignments`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  const insight = assignment.instructionsMaterial?.insight;
  const fileStatus = assignment.instructionsMaterial?.processingStatus;
  const analysisStatus = assignment.instructionsMaterial?.analysisStatus;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {assignment.status === "DRAFT" ? (
            <Badge variant="outline" className="border-warning/60 text-warning">
              Draft — hidden from students
            </Badge>
          ) : (
            <Badge>Published</Badge>
          )}
          {assignment.submissionsLocked && (
            <Badge variant="outline">Submissions locked</Badge>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            variant={assignment.status === "DRAFT" ? "default" : "outline"}
            onClick={handlePublishToggle}
            disabled={saving}
          >
            {assignment.status === "DRAFT" ? "Publish" : "Unpublish"}
          </Button>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Basics</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="title">Title</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="instructionsText">Instructions (typed)</Label>
              <Textarea
                id="instructionsText"
                value={instructionsText}
                onChange={(e) => setInstructionsText(e.target.value)}
                rows={6}
                placeholder="Goals, deliverables, rubric, anything that should appear on the student page if no PDF is uploaded."
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dueAt">Due date (display only)</Label>
                <Input
                  id="dueAt"
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Mode</Label>
                <Select
                  value={mode}
                  onValueChange={(v) =>
                    setMode(v as "GROUP" | "INDIVIDUAL")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GROUP">Group</SelectItem>
                    <SelectItem value="INDIVIDUAL">Individual</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {mode === "GROUP" && (
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>How groups are formed</Label>
                  <Select
                    value={groupMode}
                    onValueChange={(v) =>
                      setGroupMode(
                        v as
                          | "PROFESSOR_CREATED"
                          | "SELF_ASSIGN"
                          | "AUTO_GENERATED"
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PROFESSOR_CREATED">
                        Professor creates manually
                      </SelectItem>
                      <SelectItem value="SELF_ASSIGN">
                        Students join with a code
                      </SelectItem>
                      <SelectItem value="AUTO_GENERATED">
                        Auto-generate from enrollment
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="maxGroupSize">Max group size</Label>
                  <Input
                    id="maxGroupSize"
                    type="number"
                    min={2}
                    max={20}
                    value={maxGroupSize}
                    onChange={(e) =>
                      setMaxGroupSize(parseInt(e.target.value) || 6)
                    }
                  />
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Instructions file (optional)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!assignment.instructionsMaterial ? (
              <div className="rounded-md border border-dashed p-6 text-center">
                <FileText className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Upload a PDF, DOCX, TXT, or MD file. Students see the
                  AI-generated breakdown — the original file is hidden by
                  default.
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload className="h-4 w-4" />
                  {uploading ? "Uploading..." : "Upload file"}
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {assignment.instructionsMaterial.originalFileName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(
                          assignment.instructionsMaterial.fileSize
                        )}{" "}
                        ·{" "}
                        {fileStatus === "READY" && analysisStatus === "COMPLETED"
                          ? "Ready"
                          : fileStatus === "FAILED" ||
                              analysisStatus === "FAILED"
                            ? "Analysis failed — students see typed instructions"
                            : "Processing..."}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleFileDelete}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                {insight?.shortSummary && (
                  <div className="rounded-md bg-muted/40 p-3">
                    <p className="text-xs font-medium text-muted-foreground mb-1">
                      AI summary preview
                    </p>
                    <p className="text-sm">{insight.shortSummary}</p>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      Show original file to students
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Off (default): students only see the AI breakdown. On:
                      students can also download the raw file.
                    </p>
                  </div>
                  <Switch
                    checked={pdfVisible}
                    onCheckedChange={setPdfVisible}
                  />
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Behavior</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-md border p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">AI assignment chat</p>
                <p className="text-xs text-muted-foreground">
                  Students can ask the AI assistant questions about the
                  assignment.
                </p>
              </div>
              <Switch
                checked={chatEnabled}
                onCheckedChange={setChatEnabled}
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Lock submissions</p>
                <p className="text-xs text-muted-foreground">
                  When on, students cannot upload or replace files.
                </p>
              </div>
              <Switch
                checked={submissionsLocked}
                onCheckedChange={handleLockToggle}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            onClick={handleDelete}
          >
            <Trash2 className="h-4 w-4" />
            Delete assignment
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </form>
    </div>
  );
}
