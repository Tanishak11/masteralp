/**
 * Phase 17 — marketplace listing payload preview.
 *
 * Static (server-renderable) tile that shows quick stats from the
 * frozen export payload. We keep it intentionally minimal — full
 * question / concept inspection is a 17b feature.
 */

import type { MarketplaceKind } from "@/generated/prisma/enums";

interface Props {
  kind: MarketplaceKind;
  payload: unknown;
}

export function PayloadPreview({ kind, payload }: Props) {
  const p = (payload ?? {}) as {
    questions?: unknown[];
    concepts?: unknown[];
    prerequisites?: unknown[];
    questionBankName?: string;
  };
  const stats = {
    questions: Array.isArray(p.questions) ? p.questions.length : 0,
    concepts: Array.isArray(p.concepts) ? p.concepts.length : 0,
    prerequisites: Array.isArray(p.prerequisites) ? p.prerequisites.length : 0,
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">
        Payload preview
      </p>
      <div className="grid grid-cols-3 gap-3 text-sm">
        {kind === "QUESTION_BANK" ? (
          <>
            <Stat label="Questions" value={stats.questions} />
            <Stat label="Concepts" value={stats.concepts} />
            <Stat label="QB name" value={p.questionBankName ?? "—"} />
          </>
        ) : (
          <>
            <Stat label="Concepts" value={stats.concepts} />
            <Stat label="Prerequisites" value={stats.prerequisites} />
            <Stat label="Schema" value={"v1"} />
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-border/60 bg-background p-2">
      <p className="text-[10px] uppercase text-muted-foreground">{label}</p>
      <p className="text-base font-semibold tabular-nums truncate">{value}</p>
    </div>
  );
}
