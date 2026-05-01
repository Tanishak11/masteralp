"use client";

import { useState } from "react";
import { TrendingDown, Pause, AlertOctagon, Eye, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AtRiskStudent } from "@/lib/types/cohort";

/**
 * Phase 13 — at-risk students list (anonymized).
 *
 * Click "Reveal" → modal asks for justification → POST to
 * /cohort/deanonymize → display name + email. The audit row is
 * written server-side BEFORE the response, so the action is logged
 * even if the network drops mid-stream.
 */
export function AtRiskStudentsList({
  students,
  courseId,
}: {
  students: AtRiskStudent[];
  courseId: string;
}) {
  if (students.length === 0) {
    return (
      <Card>
        <Title>At-risk students</Title>
        <p className="text-xs text-muted-foreground">
          No students currently triggering risk thresholds.
        </p>
      </Card>
    );
  }
  return (
    <Card>
      <Title>At-risk students ({students.length})</Title>
      <ul className="space-y-1.5">
        {students.map((s) => (
          <li key={s.anonId}>
            <StudentRow student={s} courseId={courseId} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function StudentRow({
  student,
  courseId,
}: {
  student: AtRiskStudent;
  courseId: string;
}) {
  const Icon =
    student.riskKind === "trending_down"
      ? TrendingDown
      : student.riskKind === "stalled"
        ? Pause
        : AlertOctagon;
  const color =
    student.riskKind === "trending_down"
      ? "text-amber-500"
      : student.riskKind === "stalled"
        ? "text-muted-foreground"
        : "text-rose-500";

  const [revealed, setRevealed] = useState<{ name: string | null; email: string | null } | null>(
    null,
  );
  const [showModal, setShowModal] = useState(false);
  const [justification, setJustification] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReveal() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/professor/courses/${courseId}/cohort/deanonymize`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            realIdHash: student.realIdHash,
            justification,
          }),
        },
      );
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        setError(text || `Reveal failed (HTTP ${res.status})`);
        return;
      }
      const data = (await res.json()) as { student: { name: string | null; email: string } };
      setRevealed({ name: data.student.name, email: data.student.email });
      setShowModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 text-xs">
        <Icon className={cn("h-3.5 w-3.5 shrink-0", color)} />
        <span className="font-mono w-20 text-muted-foreground">{student.anonId}</span>
        <span className="flex-1 min-w-0 truncate">{student.riskNote}</span>
        {revealed ? (
          <span className="text-foreground font-medium truncate">
            {revealed.name ?? revealed.email}
          </span>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[10px]"
            onClick={() => setShowModal(true)}
          >
            <Eye className="h-3 w-3 mr-1" /> Reveal
          </Button>
        )}
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
          onClick={() => !submitting && setShowModal(false)}
        >
          <div
            className="bg-card border border-border rounded-xl p-5 max-w-md w-full mx-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-semibold mb-1">
              Reveal student {student.anonId}
            </p>
            <p className="text-xs text-muted-foreground mb-3">
              This action is logged. Provide a brief justification for the audit
              record (≥10 chars).
            </p>
            <textarea
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              disabled={submitting}
              placeholder="e.g. Reaching out to schedule office-hours follow-up before midterm."
              rows={3}
              className="w-full text-xs rounded-lg border border-border/60 bg-background px-3 py-2 focus:border-primary focus:outline-none resize-none"
            />
            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400 mt-2">{error}</p>
            )}
            <div className="flex justify-end gap-2 mt-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowModal(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleReveal}
                disabled={justification.trim().length < 10 || submitting}
              >
                {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Reveal"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border/40 bg-card p-4 space-y-2.5">
      {children}
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
      {children}
    </p>
  );
}
