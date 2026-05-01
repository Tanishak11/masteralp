"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Users, EyeOff, Eye, Loader2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

/**
 * UX Wave 4 — at-risk students list with anonymized IDs.
 *
 * Per master-plan §20.1: "Anonymized IDs deanonymize only when the
 * professor flags a specific student for intervention (audited)." Each
 * row carries a "Reveal" button that fires the audit + reveals the
 * real student name on the row.
 */

export type AtRiskStudentRow = {
  anonId: string;
  realIdHash: string;
  riskKind: string;
  riskNote: string;
};

type Props = {
  courseId: string;
  students: AtRiskStudentRow[];
};

const RISK_TINT: Record<string, string> = {
  STALLED:       "bg-momentum-soft  text-momentum-deep border-momentum/30",
  DECLINING:     "bg-destructive/10 text-destructive    border-destructive/30",
  ABSENT:        "bg-thinking-soft  text-thinking       border-thinking/30",
  LOW_MASTERY:   "bg-destructive/10 text-destructive    border-destructive/30",
  AT_RISK:       "bg-momentum-soft  text-momentum-deep border-momentum/30",
};

export function AtRiskStudentsListV2({ courseId, students }: Props) {
  return (
    <article className="rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-3">
      <header className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
          <Users className="h-3 w-3 text-thinking" />
          Students at risk
        </p>
        <Badge
          variant="outline"
          className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
        >
          {students.length}
        </Badge>
      </header>
      <p className="text-[11px] text-ink-subtle leading-relaxed flex items-start gap-1.5">
        <EyeOff className="h-3 w-3 mt-0.5 shrink-0" />
        Identities are masked until you flag a specific student for follow-up.
        That action is audited.
      </p>
      {students.length === 0 ? (
        <p className="text-xs text-ink-muted">No students currently flagged.</p>
      ) : (
        <ul className="space-y-2">
          {students.slice(0, 8).map((s) => (
            <StudentRow key={s.anonId} courseId={courseId} student={s} />
          ))}
        </ul>
      )}
    </article>
  );
}

function StudentRow({ courseId, student }: { courseId: string; student: AtRiskStudentRow }) {
  const [revealed, setRevealed] = useState<{ name: string; email: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const tint = RISK_TINT[student.riskKind] ?? "bg-momentum-soft text-momentum-deep border-momentum/30";

  async function reveal() {
    setBusy(true);
    try {
      const r = await fetch(
        `/api/professor/courses/${courseId}/at-risk/deanonymize`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ realIdHash: student.realIdHash, anonId: student.anonId }),
        },
      );
      if (!r.ok) throw new Error(await r.text());
      const j = (await r.json()) as { name?: string; email?: string };
      setRevealed({ name: j.name ?? "Unknown", email: j.email ?? "" });
      toast.success("Revealed (audited).");
      router.refresh();
    } catch (err) {
      toast.error("Couldn't reveal — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex items-center gap-3 rounded-tile border border-border bg-card p-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-pill bg-secondary text-ink-muted font-mono text-[11px]">
        {student.anonId.slice(-4)}
      </span>
      <div className="flex-1 min-w-0">
        {revealed ? (
          <>
            <p className="text-sm font-medium text-ink-strong truncate">{revealed.name}</p>
            <p className="text-[11px] text-ink-muted truncate">{revealed.email}</p>
          </>
        ) : (
          <p className="text-sm font-mono text-ink-muted truncate">{student.anonId}</p>
        )}
        <p className="text-[11px] text-ink-subtle mt-0.5">{student.riskNote}</p>
      </div>
      <Badge
        variant="outline"
        className={cn(
          "shrink-0 rounded-pill text-[10px] font-bold uppercase tracking-widest",
          tint,
        )}
      >
        <AlertTriangle className="h-3 w-3 mr-1" />
        {student.riskKind}
      </Badge>
      {!revealed && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={reveal}
          disabled={busy}
          className="rounded-pill text-[11px] font-semibold gap-1.5 border-border shrink-0"
        >
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
          Reveal
        </Button>
      )}
    </li>
  );
}
