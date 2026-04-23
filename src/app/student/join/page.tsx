"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { Loader2, BookOpen, CheckCircle2, Hourglass, AlertCircle } from "lucide-react";
import { toast } from "sonner";

// ── Three-state flow ────────────────────────────────────────────────────
//
//  enter-code            → just the join-code input (legacy behavior).
//  enter-id              → server returned 400 STUDENT_ID_REQUIRED; reveal
//                          the studentId input. Course is gated.
//  id-mismatch           → server returned 400 ID_NOT_ON_ROSTER; show the
//                          "double check your ID" message + "My ID is
//                          correct — request manual review" button.
//
//  After a successful POST: render either an "Enrolled" success card or a
//  "Request submitted" pending card depending on the response status.
type Step = "enter-code" | "enter-id" | "id-mismatch";

interface JoinedCourse {
  id: string;
  title: string;
  code: string;
}

export default function JoinCoursePage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [studentId, setStudentId] = useState("");
  const [step, setStep] = useState<Step>("enter-code");
  const [submitting, setSubmitting] = useState(false);
  const [enrolledCourse, setEnrolledCourse] = useState<JoinedCourse | null>(null);
  const [pendingCourse, setPendingCourse] = useState<JoinedCourse | null>(null);

  async function submit(opts: { requestReview?: boolean } = {}) {
    setSubmitting(true);
    try {
      const body: { code: string; studentId?: string; requestReview?: boolean } = {
        code: code.trim(),
      };
      if (studentId.trim()) body.studentId = studentId.trim();
      if (opts.requestReview) body.requestReview = true;

      const res = await fetch("/api/courses/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      // Already enrolled — surface the existing status so we render the
      // right card. PENDING_REVIEW means a previous request is awaiting
      // professor action; APPROVED means just send them to the course.
      if (res.status === 409) {
        if (data.status === "PENDING_REVIEW") {
          setPendingCourse(data.course);
          return;
        }
        if (data.status === "DENIED") {
          toast.error(
            "Your previous request to join this course was denied. Contact your professor.",
          );
          return;
        }
        toast.info("You're already enrolled in this course.");
        router.push(`/student/courses/${data.course.id}`);
        return;
      }

      if (!res.ok) {
        // Course is gated and we didn't send a studentId yet.
        if (data.error === "STUDENT_ID_REQUIRED") {
          setStep("enter-id");
          return;
        }
        // Sent a studentId but it wasn't on the roster.
        if (data.error === "ID_NOT_ON_ROSTER") {
          setStep("id-mismatch");
          return;
        }
        throw new Error(data.error || "Failed to join");
      }

      if (data.status === "PENDING_REVIEW") {
        setPendingCourse(data.course);
        return;
      }

      setEnrolledCourse(data.course);
      toast.success(`Enrolled in ${data.course.code}!`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Invalid join code";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  // ── Success / pending cards ──────────────────────────────────────────
  if (enrolledCourse) {
    return (
      <>
        <PageHeader title="Join a Course" />
        <Card className="max-w-md mx-auto">
          <CardContent className="flex flex-col items-center py-12">
            <CheckCircle2 className="h-12 w-12 text-success mb-4" />
            <h3 className="text-lg font-semibold mb-1">Enrolled!</h3>
            <p className="text-sm text-muted-foreground mb-6">
              You&apos;ve been added to {enrolledCourse.code} — {enrolledCourse.title}
            </p>
            <Button onClick={() => router.push("/student/dashboard")}>
              Go to dashboard
            </Button>
          </CardContent>
        </Card>
      </>
    );
  }

  if (pendingCourse) {
    return (
      <>
        <PageHeader title="Join a Course" />
        <Card className="max-w-md mx-auto">
          <CardContent className="flex flex-col items-center py-12 text-center">
            <Hourglass className="h-12 w-12 text-amber-600 mb-4" />
            <h3 className="text-lg font-semibold mb-1">Request submitted</h3>
            <p className="text-sm text-muted-foreground mb-6 max-w-xs">
              Your request to join <strong>{pendingCourse.code}</strong> is awaiting
              your professor&apos;s review. You&apos;ll be enrolled once they approve it.
            </p>
            <Button variant="outline" onClick={() => router.push("/student/dashboard")}>
              Back to dashboard
            </Button>
          </CardContent>
        </Card>
      </>
    );
  }

  // ── Form ─────────────────────────────────────────────────────────────
  return (
    <>
      <PageHeader
        title="Join a Course"
        description="Enter the join code shared by your professor."
      />
      <Card className="max-w-md mx-auto">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            Enter join code
          </CardTitle>
          <CardDescription>
            Your professor will share a 6-character code. Enter it below to enroll.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (step === "enter-code" && code.trim().length < 4) return;
              if (step === "enter-id" && (!code.trim() || !studentId.trim())) return;
              void submit();
            }}
            className="space-y-4"
          >
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                Join code
              </label>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. ABC123"
                maxLength={6}
                className="text-center text-lg font-mono tracking-widest h-12"
                disabled={step !== "enter-code"}
                autoFocus={step === "enter-code"}
              />
            </div>

            {step !== "enter-code" && (
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                  Student ID
                </label>
                <Input
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value.toUpperCase())}
                  placeholder="e.g. 012345678"
                  maxLength={32}
                  className="text-center text-base font-mono tracking-wide h-12"
                  autoFocus
                />
                <p className="text-xs text-muted-foreground mt-1.5">
                  This course requires a verified student ID to join.
                </p>
              </div>
            )}

            {step === "id-mismatch" && (
              <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">Double-check your student ID</p>
                  <p className="text-xs mt-0.5">
                    The ID you entered isn&apos;t on this course&apos;s approved
                    list. Confirm you typed it correctly. If you&apos;re sure
                    it&apos;s right, request manual review below.
                  </p>
                </div>
              </div>
            )}

            {step === "id-mismatch" ? (
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  className="w-full"
                  disabled={submitting || !studentId.trim()}
                  onClick={() => void submit()}
                >
                  {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Try again with the corrected ID
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={submitting}
                  onClick={() => void submit({ requestReview: true })}
                >
                  My ID is correct — request manual review
                </Button>
              </div>
            ) : (
              <Button
                type="submit"
                className="w-full"
                disabled={
                  submitting ||
                  code.trim().length < 4 ||
                  (step === "enter-id" && !studentId.trim())
                }
              >
                {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {step === "enter-code" ? "Join course" : "Continue"}
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
    </>
  );
}
