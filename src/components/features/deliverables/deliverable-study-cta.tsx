"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sparkles, Loader2 } from "lucide-react";

interface Props {
  courseId: string;
  keyDateId: string;
  conceptCount: number;
}

/** Primary CTA on the Deliverable study page. Posts to the study route
 *  which picks the student's weakest linked concept and spawns a Mastery
 *  Path session via startSession, then navigates into the session UI. */
export function DeliverableStudyCta({ courseId, keyDateId, conceptCount }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const disabled = conceptCount === 0;

  async function onStart() {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/deliverables/${keyDateId}/study`,
        { method: "POST" }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Failed to start" }));
        throw new Error(err.error || "Failed to start study session");
      }
      const state = (await res.json()) as { sessionId?: string };
      if (state.sessionId) {
        router.push(`/student/courses/${courseId}/mastery-path/session/${state.sessionId}`);
      } else {
        router.push(`/student/courses/${courseId}/mastery-path`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start");
      setBusy(false);
    }
  }

  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="flex items-center gap-4 py-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary shrink-0">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Focus practice for this deliverable</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {disabled
              ? "This deliverable doesn't have linked concepts yet. Ask your professor to review the syllabus."
              : `We'll start with your weakest linked concept (${conceptCount} total) and work outward.`}
          </p>
        </div>
        <Button onClick={onStart} disabled={busy || disabled}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
          Start study session
        </Button>
      </CardContent>
    </Card>
  );
}
