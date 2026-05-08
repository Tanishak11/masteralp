/**
 * Phase 16 — credential card.
 *
 * Server-renderable presentation tile for one credential. Shared by
 * `/student/credentials`, `/u/[handle]`, and the listing on
 * `/verify/[id]`.
 */

import Link from "next/link";
import type { CredentialEvidence, CredentialLevel } from "@/lib/types/credentials";

interface Props {
  credentialId: string;
  level: CredentialLevel;
  universalConceptName: string;
  issuedAt: string;
  evidence: CredentialEvidence;
  revoked?: boolean;
  verificationCount?: number;
  showVerifyLink?: boolean;
}

export function CredentialCard({
  credentialId,
  level,
  universalConceptName,
  issuedAt,
  evidence,
  revoked = false,
  verificationCount,
  showVerifyLink = true,
}: Props) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1">
            <LevelBadge level={level} />
            {revoked ? (
              <span className="px-1.5 py-0.5 text-[10px] font-medium uppercase rounded bg-destructive/15 text-destructive">
                Revoked
              </span>
            ) : null}
          </div>
          <h3 className="text-sm font-semibold truncate">{universalConceptName}</h3>
          <p className="text-[11px] text-muted-foreground">
            Issued {new Date(issuedAt).toLocaleDateString()}
            {verificationCount !== undefined
              ? ` · ${verificationCount} verification${verificationCount === 1 ? "" : "s"}`
              : ""}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <Stat label="Mastery" value={`${(evidence.pKnown * 100).toFixed(0)}%`} />
        <Stat
          label="Evidence"
          value={`${evidence.counts.answeredQuestions} q · ${evidence.counts.workAnalyses} wa`}
        />
        <Stat
          label="Adaptive tests"
          value={String(evidence.counts.adaptiveTests)}
        />
        <Stat
          label="Courses"
          value={`${evidence.counts.contributingCourses}`}
          tip={evidence.sourceCourseCodes.join(", ")}
        />
      </div>

      {showVerifyLink ? (
        <div className="flex items-center justify-between text-xs">
          <Link
            href={`/verify/${credentialId}`}
            className="text-primary hover:underline"
          >
            verify.masteralp.com/{credentialId.slice(0, 12)}…
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function LevelBadge({ level }: { level: CredentialLevel }) {
  const palette: Record<CredentialLevel, string> = {
    1: "bg-slate-200 text-slate-700",
    2: "bg-blue-200 text-blue-800",
    3: "bg-emerald-200 text-emerald-800",
    4: "bg-amber-200 text-amber-800",
    5: "bg-fuchsia-200 text-fuchsia-800",
  };
  return (
    <span
      className={`px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded ${palette[level]}`}
    >
      Level {level}
    </span>
  );
}

function Stat({ label, value, tip }: { label: string; value: string; tip?: string }) {
  return (
    <div
      className="rounded-md border border-border/60 bg-background p-2"
      title={tip}
    >
      <p className="text-[10px] uppercase text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold tabular-nums truncate">{value}</p>
    </div>
  );
}
