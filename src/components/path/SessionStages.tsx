import type { SessionStageSummary } from "@/lib/types/path";

/**
 * SessionStages — three labeled cards summarizing what the student is
 * about to do, plus an "endpoint" line describing where they'll be when
 * they finish.
 *
 * The stages are a UI rollup of the 6-block session journey:
 *   - Warm  = anchor + teach-back
 *   - Focus = review + rest + stretch
 *   - Apply = reflection
 *
 * Pure presentation. The summary is built upstream by
 * `src/lib/services/session-stages-builder.ts`. Server component.
 */
export function SessionStages({
  stages,
  endpointText,
}: {
  stages: SessionStageSummary[];
  endpointText?: string | undefined;
}) {
  if (stages.length === 0) return null;

  return (
    <section
      aria-labelledby="path-stages-title"
      className="mx-auto w-full max-w-2xl px-4"
    >
      <h2
        id="path-stages-title"
        className="
          mb-4 text-[11px] font-medium uppercase tracking-[0.18em]
          text-muted-foreground
        "
      >
        Your session
      </h2>

      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stages.map((stage, idx) => (
          <li
            key={stage.id}
            className="
              flex flex-col gap-1 rounded-lg border border-border/60
              bg-background/60 p-4
            "
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                {`Stage ${idx + 1}`}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground/80">
                {stage.estimatedMinutes > 0
                  ? `${stage.estimatedMinutes} min`
                  : "—"}
              </span>
            </div>
            <h3 className="text-base font-semibold text-foreground">
              {stage.label}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {stage.description}
            </p>
          </li>
        ))}
      </ol>

      {endpointText ? (
        <p className="mt-4 text-sm leading-relaxed text-foreground/80">
          <span className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            When you finish
          </span>
          {"  "}
          <span>{endpointText}</span>
        </p>
      ) : null}
    </section>
  );
}
