import { CheckCircle2, XCircle, Clock, Terminal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

/**
 * UX Wave 3 — calm sandbox result panel.
 *
 * Renders pass/fail counts + per-test rows + a stdout/stderr preview.
 * Used by the Phase 18 open-response question types after a sandbox
 * run completes.
 */

export type SandboxTest = {
  name: string;
  passed: boolean;
  message?: string | null;
  durationMs?: number;
};

type Props = {
  status: "success" | "compile_error" | "timeout" | "runtime_error";
  passed: number;
  total: number;
  runtimeMs: number;
  tests: SandboxTest[];
  stdoutPreview?: string;
  stderrPreview?: string;
  className?: string;
};

export function SandboxResultPanel({
  status,
  passed,
  total,
  runtimeMs,
  tests,
  stdoutPreview,
  stderrPreview,
  className,
}: Props) {
  const allPassed = status === "success" && passed === total && total > 0;
  const failed = total - passed;
  const headerStatus =
    allPassed
      ? { tint: "border-progress/30 bg-progress-soft text-progress-deep", label: "All tests passed" }
      : status !== "success"
        ? { tint: "border-destructive/30 bg-destructive/10 text-destructive", label: prettyStatus(status) }
        : { tint: "border-momentum/30 bg-momentum-soft text-momentum-deep", label: `${passed}/${total} tests passed` };

  return (
    <section
      className={cn(
        "rounded-card border bg-card shadow-depth-1 overflow-hidden",
        headerStatus.tint.replace(/text-\S+/, "").replace(/bg-\S+/, ""),
        "border-border",
        className,
      )}
    >
      <header className="flex items-center justify-between gap-3 flex-wrap p-4 border-b border-border bg-surface-warm">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
          <Terminal className="h-3 w-3" />
          Sandbox result
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge
            variant="outline"
            className={cn(
              "rounded-pill text-[10px] font-bold uppercase tracking-widest",
              headerStatus.tint,
            )}
          >
            {headerStatus.label}
          </Badge>
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-ink-muted">
            <Clock className="h-3 w-3" />
            {runtimeMs}ms
          </span>
        </div>
      </header>

      {tests.length > 0 && (
        <ul className="divide-y divide-border">
          {tests.map((t, i) => (
            <li
              key={`${t.name}-${i}`}
              className="flex items-start gap-3 p-3 text-sm"
            >
              {t.passed ? (
                <CheckCircle2 className="h-4 w-4 text-progress-deep mt-0.5 shrink-0" strokeWidth={2.4} />
              ) : (
                <XCircle className="h-4 w-4 text-destructive mt-0.5 shrink-0" strokeWidth={2.4} />
              )}
              <div className="min-w-0 flex-1">
                <p className={cn(
                  "font-mono text-[13px] truncate",
                  t.passed ? "text-ink-strong" : "text-destructive",
                )}>
                  {t.name}
                </p>
                {t.message && !t.passed && (
                  <p className="mt-0.5 text-[12px] leading-snug text-ink-muted whitespace-pre-wrap font-mono">
                    {t.message}
                  </p>
                )}
              </div>
              {typeof t.durationMs === "number" && (
                <span className="text-[10px] text-ink-subtle font-mono shrink-0">
                  {t.durationMs}ms
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {(stdoutPreview || stderrPreview) && (
        <div className="border-t border-border bg-surface-night p-4 space-y-3 text-[12px] font-mono">
          {stdoutPreview && (
            <pre className="whitespace-pre-wrap text-ink-subtle">
              <span className="text-thinking">stdout</span>
              {"\n"}
              {stdoutPreview}
            </pre>
          )}
          {stderrPreview && (
            <pre className="whitespace-pre-wrap text-destructive/90">
              <span className="text-destructive">stderr</span>
              {"\n"}
              {stderrPreview}
            </pre>
          )}
        </div>
      )}

      {failed === 0 && total === 0 && status !== "success" && (
        <p className="p-4 text-sm text-ink-muted">No tests reported.</p>
      )}
    </section>
  );
}

function prettyStatus(s: Props["status"]): string {
  switch (s) {
    case "compile_error": return "Compile error";
    case "timeout":       return "Timed out";
    case "runtime_error": return "Runtime error";
    default:              return s;
  }
}
