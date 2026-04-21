"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Users, Loader2, AlertTriangle, ArrowRight, Upload, Search, AlertCircle, RefreshCcw, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";

interface MasteryInfo {
  conceptCount: number;
  mastered: number;
  misconceptions: number;
  unstable: number;
  avgScore: number | null;
}

interface Enrollment {
  id: string;
  student: { id: string; name: string; email: string };
  enrolledAt: string;
  mastery?: MasteryInfo;
  attemptAvg?: number | null;
}

export default function CourseStudentsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [email, setEmail] = useState("");
  const [adding, setAdding] = useState(false);
  const [bulkEmails, setBulkEmails] = useState("");
  const [bulkAdding, setBulkAdding] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const { data: enrollments = [], isLoading: loading, isError, refetch } = useQuery<Enrollment[]>({
    queryKey: ["course-students", courseId],
    queryFn: async () => {
      const [enrollRes, masteryRes] = await Promise.all([
        fetch(`/api/courses/${courseId}/students`),
        fetch(`/api/courses/${courseId}/mastery`),
      ]);

      const mastery: Record<string, MasteryInfo> = {};
      if (masteryRes.ok) {
        const masteryData = await masteryRes.json();
        if (masteryData.students) {
          for (const s of masteryData.students) {
            const concepts = s.concepts ?? [];
            mastery[s.studentId] = {
              conceptCount: concepts.length,
              mastered: concepts.filter((c: { level: string }) =>
                c.level === "MASTERED"
              ).length,
              misconceptions: concepts.filter((c: { hasMisconceptions: boolean }) =>
                c.hasMisconceptions
              ).length,
              unstable: concepts.filter((c: { isUnstable: boolean; hasMisconceptions: boolean }) =>
                c.isUnstable && !c.hasMisconceptions
              ).length,
              avgScore: concepts.length > 0
                ? Math.round(
                    concepts.reduce((s: number, c: { score: number }) => s + c.score, 0) /
                      concepts.length
                  )
                : null,
            };
          }
        }
      }

      if (!enrollRes.ok) {
        throw new Error("Failed to load students");
      }
      const data = await enrollRes.json();
      return (data.enrollments ?? []).map((e: Enrollment) => ({
        ...e,
        mastery: mastery[e.student.id],
      }));
    },
  });

  async function handleEnroll(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);

    const res = await fetch(`/api/courses/${courseId}/students`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });

    if (res.ok) {
      toast.success("Student enrolled");
      setEmail("");
      setShowAdd(false);
      queryClient.invalidateQueries({ queryKey: ["course-students", courseId] });
    } else {
      const data = await res.json();
      toast.error(data.error || "Failed to enroll student");
    }
    setAdding(false);
  }

  async function handleBulkEnroll(e: React.FormEvent) {
    e.preventDefault();
    setBulkAdding(true);

    const emails = bulkEmails
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (emails.length === 0) {
      toast.error("Enter at least one email");
      setBulkAdding(false);
      return;
    }

    const res = await fetch(`/api/courses/${courseId}/students/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emails }),
    });

    if (res.ok) {
      const result = await res.json();
      toast.success(
        `${result.enrolled} enrolled, ${result.alreadyEnrolled} already enrolled${
          result.notFound.length > 0 ? `, ${result.notFound.length} not found` : ""
        }`
      );
      setBulkEmails("");
      setShowBulk(false);
      queryClient.invalidateQueries({ queryKey: ["course-students", courseId] });
    } else {
      toast.error("Bulk enrollment failed");
    }
    setBulkAdding(false);
  }

  const filtered = searchQuery
    ? enrollments.filter(
        (e) =>
          e.student.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          e.student.email.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : enrollments;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10">
          <AlertCircle className="h-6 w-6 text-destructive" />
        </div>
        <div>
          <h3 className="font-medium mb-1">Failed to load students</h3>
          <p className="text-sm text-muted-foreground">Something went wrong. Please try again.</p>
        </div>
        <Button variant="outline" onClick={() => refetch()}>
          <RefreshCcw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold">Students</h2>
          <p className="text-sm text-muted-foreground">
            {enrollments.length} enrolled
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowBulk(true)}>
            <Upload className="mr-2 h-4 w-4" />
            Bulk import
          </Button>
          <Button onClick={() => setShowAdd(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Enroll student
          </Button>
        </div>
      </div>

      {enrollments.length > 5 && (
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-10"
          />
        </div>
      )}

      {filtered.length === 0 && enrollments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <div className="h-12 w-12 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-4">
              <Users className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="font-medium mb-1">No students enrolled</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Add students by their email address.
            </p>
            <Button onClick={() => setShowAdd(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Enroll student
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.length === 0 && searchQuery && (
            <p className="text-sm text-muted-foreground text-center py-8">
              No students match &quot;{searchQuery}&quot;
            </p>
          )}
          {filtered.map((e) => {
            const m = e.mastery;
            return (
              <Link
                key={e.id}
                href={`/professor/courses/${courseId}/students/${e.student.id}`}
                className="block"
              >
                <Card className="transition-colors hover:bg-muted/20">
                  <CardContent className="py-3">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-9 w-9">
                        <AvatarFallback className="text-xs">
                          {e.student.name
                            .split(" ")
                            .map((n) => n[0])
                            .join("")
                            .toUpperCase()
                            .slice(0, 2)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium">{e.student.name}</p>
                          {m?.misconceptions ? (
                            <Badge variant="destructive" className="text-xs">
                              <AlertTriangle className="mr-1 h-3 w-3" />
                              {m.misconceptions} misconception{m.misconceptions !== 1 ? "s" : ""}
                            </Badge>
                          ) : null}
                          {m?.unstable ? (
                            <Badge variant="secondary" className="text-xs">
                              {m.unstable} unstable
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {e.student.email}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {m?.avgScore != null && (
                          <div className="text-right">
                            <p className="text-sm font-semibold tabular-nums">
                              {m.avgScore}%
                            </p>
                            <p className="text-xs text-muted-foreground">
                              mastery
                            </p>
                          </div>
                        )}
                        {m?.conceptCount ? (
                          <div className="text-right">
                            <p className="text-sm font-semibold tabular-nums">
                              {m.mastered}/{m.conceptCount}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              mastered
                            </p>
                          </div>
                        ) : null}
                        <ArrowRight className="h-4 w-4 text-muted-foreground" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enroll a student</DialogTitle>
            <DialogDescription>
              Enter the student&apos;s email. They must have a registered MasterAlp account.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEnroll} className="space-y-4">
            <div className="space-y-2">
              <Label>Student email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@university.edu"
                required
                autoFocus
                className="h-11"
              />
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" type="button" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={adding}>
                {adding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Enroll
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showBulk} onOpenChange={setShowBulk}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bulk enroll students</DialogTitle>
            <DialogDescription>
              Upload a CSV (one email per row, or first column = email) or paste emails directly.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBulkEnroll} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="roster-csv" className="cursor-pointer">
                <span className="inline-flex items-center gap-2 rounded-md border border-dashed border-border bg-muted/30 px-3 py-2 text-sm hover:bg-muted/50 transition-colors">
                  <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                  Upload roster.csv
                </span>
              </Label>
              <input
                id="roster-csv"
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    // Take the first @-containing cell of every row. This
                    // handles SIS exports where the email column isn't
                    // necessarily first (e.g. lastname, firstname, email).
                    // Header rows naturally drop out because no cell has @.
                    const text = String(reader.result ?? "");
                    const emails = text
                      .split(/\r?\n/)
                      .map((line) => {
                        const cells = line.split(",").map((c) =>
                          c.trim().replace(/^"|"$/g, "")
                        );
                        return cells.find((c) => c.includes("@")) ?? "";
                      })
                      .filter((cell) => cell.length > 0);
                    if (emails.length === 0) {
                      toast.error("No emails found in CSV");
                      return;
                    }
                    setBulkEmails(
                      bulkEmails.trim()
                        ? `${bulkEmails.trim()}\n${emails.join("\n")}`
                        : emails.join("\n")
                    );
                    toast.success(`Loaded ${emails.length} email${emails.length !== 1 ? "s" : ""} from CSV`);
                  };
                  reader.readAsText(file);
                  // Allow re-uploading the same file in the same session.
                  e.target.value = "";
                }}
              />
            </div>
            <div className="space-y-2">
              <Label>Student emails</Label>
              <Textarea
                value={bulkEmails}
                onChange={(e) => setBulkEmails(e.target.value)}
                placeholder={"student1@university.edu\nstudent2@university.edu\nstudent3@university.edu"}
                rows={6}
              />
              <p className="text-xs text-muted-foreground">
                Students who haven&apos;t registered yet will be reported back so you can invite them.
              </p>
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" type="button" onClick={() => setShowBulk(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={bulkAdding}>
                {bulkAdding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Enroll all
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
