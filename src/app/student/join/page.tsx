"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { Loader2, BookOpen, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

export default function JoinCoursePage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState<{ title: string; code: string } | null>(null);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim().length < 4) return;

    setJoining(true);
    try {
      const res = await fetch("/api/courses/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });

      const data = await res.json();

      if (res.status === 409) {
        toast.info("You're already enrolled in this course.");
        router.push(`/student/courses/${data.course.id}`);
        return;
      }

      if (!res.ok) throw new Error(data.error || "Failed to join");

      setJoined(data.course);
      toast.success(`Enrolled in ${data.course.code}!`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Invalid join code";
      toast.error(message);
    } finally {
      setJoining(false);
    }
  }

  if (joined) {
    return (
      <>
        <PageHeader title="Join a Course" />
        <Card className="max-w-md mx-auto">
          <CardContent className="flex flex-col items-center py-12">
            <CheckCircle2 className="h-12 w-12 text-green-500 mb-4" />
            <h3 className="text-lg font-semibold mb-1">Enrolled!</h3>
            <p className="text-sm text-muted-foreground mb-6">
              You&apos;ve been added to {joined.code} — {joined.title}
            </p>
            <Button onClick={() => router.push("/student/dashboard")}>
              Go to dashboard
            </Button>
          </CardContent>
        </Card>
      </>
    );
  }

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
          <form onSubmit={handleJoin} className="space-y-4">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. ABC123"
              maxLength={6}
              className="text-center text-lg font-mono tracking-widest h-12"
              autoFocus
            />
            <Button type="submit" className="w-full" disabled={joining || code.trim().length < 4}>
              {joining && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Join course
            </Button>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
