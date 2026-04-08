"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Loader2, Save, Archive, Copy, RefreshCcw, Link2 } from "lucide-react";
import { toast } from "sonner";
import { LmsSyncPanel } from "@/components/features/integrations/lms-sync-panel";

interface Course {
  id: string;
  title: string;
  code: string;
  term: string;
  description: string | null;
  joinCode: string | null;
  isActive: boolean;
}

export default function CourseSettingsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const router = useRouter();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [term, setTerm] = useState("");
  const [description, setDescription] = useState("");
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [showArchiveDialog, setShowArchiveDialog] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const fetchCourse = useCallback(async () => {
    const res = await fetch(`/api/courses/${courseId}`);
    if (res.ok) {
      const data = await res.json();
      const c = data.course ?? data;
      setCourse(c);
      setTitle(c.title);
      setCode(c.code);
      setTerm(c.term);
      setDescription(c.description ?? "");
      setJoinCode(c.joinCode ?? null);
    }
    setLoading(false);
  }, [courseId]);

  useEffect(() => {
    fetchCourse();
  }, [fetchCourse]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/courses/${courseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, code, term, description: description || null }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success("Course updated");
      fetchCourse();
    } catch {
      toast.error("Failed to update course");
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateJoinCode() {
    setGeneratingCode(true);
    try {
      const res = await fetch(`/api/courses/${courseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generateJoinCode: true }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setJoinCode(data.course?.joinCode ?? null);
      toast.success("Join code generated");
    } catch {
      toast.error("Failed to generate join code");
    } finally {
      setGeneratingCode(false);
    }
  }

  function copyJoinCode() {
    if (joinCode) {
      navigator.clipboard.writeText(joinCode);
      toast.success("Join code copied to clipboard");
    }
  }

  async function handleArchive() {
    setArchiving(true);
    try {
      const res = await fetch(`/api/courses/${courseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success("Course archived");
      router.push("/professor/courses");
    } catch {
      toast.error("Failed to archive course");
      setArchiving(false);
      setShowArchiveDialog(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!course) return null;

  return (
    <div className="max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Course details</CardTitle>
          <CardDescription>Update the basic information for this course.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label>Title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-10" required />
              </div>
              <div className="space-y-2">
                <Label>Code</Label>
                <Input value={code} onChange={(e) => setCode(e.target.value)} className="h-10" required />
              </div>
              <div className="space-y-2">
                <Label>Term</Label>
                <Input value={term} onChange={(e) => setTerm(e.target.value)} className="h-10" required />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </div>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-2 h-3.5 w-3.5" />}
              Save changes
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium flex items-center gap-2">
            <Link2 className="h-4 w-4" />
            Student enrollment
          </CardTitle>
          <CardDescription>
            Share a join code so students can self-enroll in this course.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {joinCode ? (
            <div className="flex items-center gap-3">
              <div className="flex-1 rounded-lg border bg-muted/30 px-4 py-3 text-center">
                <p className="text-2xl font-mono font-bold tracking-[0.3em]">{joinCode}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Students enter this at /student/join
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Button variant="outline" size="sm" onClick={copyJoinCode}>
                  <Copy className="h-3.5 w-3.5 mr-1.5" />
                  Copy
                </Button>
                <Button variant="ghost" size="sm" onClick={handleGenerateJoinCode} disabled={generatingCode}>
                  <RefreshCcw className="h-3.5 w-3.5 mr-1.5" />
                  New
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-center py-4">
              <p className="text-sm text-muted-foreground mb-3">
                No join code set. Generate one to allow students to self-enroll.
              </p>
              <Button onClick={handleGenerateJoinCode} disabled={generatingCode}>
                {generatingCode && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Generate join code
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <LmsSyncPanel courseId={courseId} />

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-base font-medium text-destructive">Danger zone</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-destructive/20 p-4">
            <div>
              <p className="text-sm font-medium">Archive course</p>
              <p className="text-xs text-muted-foreground">
                Hide this course from students. Existing data is preserved.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowArchiveDialog(true)}>
              <Archive className="mr-2 h-3.5 w-3.5" />
              Archive
            </Button>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={showArchiveDialog} onOpenChange={setShowArchiveDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive this course?</AlertDialogTitle>
            <AlertDialogDescription>
              Students will no longer be able to see or access this course. Existing
              data (assessments, attempts, grades) will be preserved but hidden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>Cancel</AlertDialogCancel>
            <Button variant="destructive" onClick={handleArchive} disabled={archiving}>
              {archiving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Archive course
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
