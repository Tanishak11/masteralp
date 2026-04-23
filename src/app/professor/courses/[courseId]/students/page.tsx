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
import { Plus, Users, Loader2, AlertTriangle, ArrowRight, Upload, Search, AlertCircle, RefreshCcw, FileSpreadsheet, ShieldCheck, Hourglass, X, CheckCircle2, XCircle, IdCard } from "lucide-react";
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
  student: { id: string; name: string; email: string; studentId?: string | null };
  enrolledAt: string;
  mastery?: MasteryInfo;
  attemptAvg?: number | null;
}

interface PendingEnrollment {
  id: string;
  enrolledAt: string;
  student: { id: string; name: string; email: string; studentId?: string | null };
}

interface RosterEntry {
  id: string;
  studentId: string;
  createdAt: string;
}

interface RosterResponse {
  entries: RosterEntry[];
  totalCount: number;
  isGated: boolean;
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

  // Roster (gated-enrollment SJSU IDs) state
  const [showRoster, setShowRoster] = useState(false);
  const [rosterIdsText, setRosterIdsText] = useState("");
  const [rosterUploading, setRosterUploading] = useState(false);
  // Track in-flight approve/deny per enrollment so the buttons can spinner.
  const [actingOn, setActingOn] = useState<string | null>(null);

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

  // Pending-review enrollments — students who joined a gated course with an
  // unrecognized student ID and chose "request manual review".
  const { data: pending = [] } = useQuery<PendingEnrollment[]>({
    queryKey: ["course-students-pending", courseId],
    queryFn: async () => {
      const res = await fetch(
        `/api/courses/${courseId}/students?status=PENDING_REVIEW`,
      );
      if (!res.ok) throw new Error("Failed to load pending requests");
      const data = await res.json();
      return data.enrollments ?? [];
    },
  });

  // Approved-IDs roster — empty list = course is wide-open, any non-empty
  // list = gated, requires matching ID at /student/join.
  const { data: roster } = useQuery<RosterResponse>({
    queryKey: ["course-roster", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/roster`);
      if (!res.ok) throw new Error("Failed to load roster");
      return res.json();
    },
  });

  async function handleApprove(enrollmentId: string) {
    setActingOn(enrollmentId);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/enrollments/${enrollmentId}/approve`,
        { method: "POST" },
      );
      if (!res.ok) throw new Error("Failed to approve");
      toast.success("Student enrolled");
      queryClient.invalidateQueries({ queryKey: ["course-students-pending", courseId] });
      queryClient.invalidateQueries({ queryKey: ["course-students", courseId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to approve");
    } finally {
      setActingOn(null);
    }
  }

  async function handleDeny(enrollmentId: string) {
    setActingOn(enrollmentId);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/enrollments/${enrollmentId}/deny`,
        { method: "POST" },
      );
      if (!res.ok) throw new Error("Failed to deny");
      toast.success("Request denied");
      queryClient.invalidateQueries({ queryKey: ["course-students-pending", courseId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to deny");
    } finally {
      setActingOn(null);
    }
  }

  async function handleRosterUpload(e: React.FormEvent) {
    e.preventDefault();
    setRosterUploading(true);
    try {
      const ids = Array.from(
        new Set(
          rosterIdsText
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      );
      if (ids.length === 0) {
        toast.error("Paste at least one student ID");
        return;
      }
      const res = await fetch(`/api/courses/${courseId}/roster`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentIds: ids }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Roster upload failed");
      }
      const result = await res.json();
      const parts = [`${result.added} added`];
      if (result.skipped > 0) parts.push(`${result.skipped} duplicates skipped`);
      if (result.autoApproved > 0)
        parts.push(`${result.autoApproved} pending requests auto-approved`);
      toast.success(parts.join(" • "));
      setRosterIdsText("");
      setShowRoster(false);
      queryClient.invalidateQueries({ queryKey: ["course-roster", courseId] });
      if (result.autoApproved > 0) {
        queryClient.invalidateQueries({ queryKey: ["course-students-pending", courseId] });
        queryClient.invalidateQueries({ queryKey: ["course-students", courseId] });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setRosterUploading(false);
    }
  }

  async function handleRosterDelete(entryId: string) {
    const res = await fetch(`/api/courses/${courseId}/roster/${entryId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("ID removed");
      queryClient.invalidateQueries({ queryKey: ["course-roster", courseId] });
    } else {
      toast.error("Failed to remove ID");
    }
  }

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

  const isGated = (roster?.totalCount ?? 0) > 0;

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

      {/* ─── Pending review panel (only when there's pending) ─────────── */}
      {pending.length > 0 && (
        <Card className="mb-4 border-amber-300/60 bg-amber-50/30 dark:bg-amber-950/10">
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-3">
              <Hourglass className="h-4 w-4 text-amber-700" />
              <h3 className="text-sm font-semibold">
                {pending.length} request{pending.length !== 1 ? "s" : ""} awaiting your review
              </h3>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              These students entered a student ID that wasn&apos;t on the
              roster, then asked for manual review. Approve to enroll them.
            </p>
            <div className="space-y-2">
              {pending.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 rounded-md border bg-background px-3 py-2"
                >
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="text-xs">
                      {p.student.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")
                        .toUpperCase()
                        .slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{p.student.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {p.student.email}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-xs">
                    <IdCard className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-mono">
                      {p.student.studentId ?? "—"}
                    </span>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 px-2 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                      disabled={actingOn === p.id}
                      onClick={() => handleApprove(p.id)}
                    >
                      {actingOn === p.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          Approve
                        </>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      disabled={actingOn === p.id}
                      onClick={() => handleDeny(p.id)}
                    >
                      <XCircle className="h-3.5 w-3.5 mr-1" />
                      Deny
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ─── Roster (approved IDs) panel ───────────────────────────────── */}
      <Card className="mb-4">
        <CardContent className="py-4">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className={`h-4 w-4 ${isGated ? "text-emerald-700" : "text-muted-foreground"}`}
              />
              <h3 className="text-sm font-semibold">
                Approved student IDs
              </h3>
              <Badge
                variant={isGated ? "default" : "secondary"}
                className="text-[11px]"
              >
                {isGated
                  ? `${roster?.totalCount} on roster — gating ON`
                  : "0 on roster — gating OFF"}
              </Badge>
            </div>
            <Button size="sm" variant="outline" onClick={() => setShowRoster(true)}>
              <Upload className="mr-2 h-3.5 w-3.5" />
              Upload IDs
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mb-3">
            {isGated
              ? "Students must enter a student ID matching this list to join. Mismatches can request manual review."
              : "Upload student IDs to require ID verification at join time. Until then, anyone with the join code can enroll."}
          </p>
          {roster && roster.entries.length > 0 && (
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {roster.entries.map((entry) => (
                <span
                  key={entry.id}
                  className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-0.5 text-xs font-mono"
                >
                  {entry.studentId}
                  <button
                    type="button"
                    onClick={() => handleRosterDelete(entry.id)}
                    className="text-muted-foreground hover:text-destructive ml-0.5"
                    aria-label={`Remove ${entry.studentId}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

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

      <Dialog open={showRoster} onOpenChange={setShowRoster}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload approved student IDs</DialogTitle>
            <DialogDescription>
              Paste one student ID per line, or upload a CSV. The course
              becomes &quot;gated&quot; once any IDs are uploaded — students
              joining must enter a matching ID.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRosterUpload} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="roster-ids-csv" className="cursor-pointer">
                <span className="inline-flex items-center gap-2 rounded-md border border-dashed border-border bg-muted/30 px-3 py-2 text-sm hover:bg-muted/50 transition-colors">
                  <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                  Upload IDs.csv
                </span>
              </Label>
              <input
                id="roster-ids-csv"
                type="file"
                accept=".csv,text/csv,text/plain"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    // Take the first non-empty cell of every row. Handles
                    // both single-column ID lists and SIS exports where
                    // the ID is the first column.
                    const text = String(reader.result ?? "");
                    const ids = text
                      .split(/\r?\n/)
                      .map((line) => {
                        const cells = line.split(",").map((c) =>
                          c.trim().replace(/^"|"$/g, ""),
                        );
                        return cells.find((c) => c.length > 0) ?? "";
                      })
                      .filter(Boolean);
                    if (ids.length === 0) {
                      toast.error("No IDs found in CSV");
                      return;
                    }
                    setRosterIdsText(
                      rosterIdsText.trim()
                        ? `${rosterIdsText.trim()}\n${ids.join("\n")}`
                        : ids.join("\n"),
                    );
                    toast.success(`Loaded ${ids.length} ID${ids.length !== 1 ? "s" : ""} from CSV`);
                  };
                  reader.readAsText(file);
                  e.target.value = "";
                }}
              />
            </div>
            <div className="space-y-2">
              <Label>Student IDs</Label>
              <Textarea
                value={rosterIdsText}
                onChange={(e) => setRosterIdsText(e.target.value)}
                placeholder={"012345001\n012345002\n012345003"}
                rows={8}
                // Override the Textarea component's field-sizing-content
                // (which auto-grows past the viewport) with a hard cap +
                // internal scroll so the Upload button stays clickable
                // when the professor pastes 30+ IDs.
                className="font-mono !max-h-48 overflow-y-auto"
              />
              <p className="text-xs text-muted-foreground">
                IDs are normalized (trimmed + uppercased) and de-duplicated. Any
                pending review requests matching a newly-uploaded ID are
                auto-approved.
              </p>
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" type="button" onClick={() => setShowRoster(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={rosterUploading}>
                {rosterUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Upload
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
