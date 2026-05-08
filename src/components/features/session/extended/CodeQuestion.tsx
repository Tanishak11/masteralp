"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter } from "@codemirror/view";
import { defaultKeymap, historyKeymap, history } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { javascript } from "@codemirror/lang-javascript";
import { oneDark } from "@codemirror/theme-one-dark";
import { Button } from "@/components/ui/button";
import { Loader2, Play, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SandboxRunResult } from "@/lib/types/sandbox";

/**
 * Phase 18 — CODE question editor + "Run tests" affordance.
 *
 * The editor state lives in this component (uncontrolled CodeMirror).
 * On "Run tests" we POST to /api/student/sandbox/run; on submit the
 * parent's onSubmit callback fires with the source as the
 * extendedAnswer payload.
 */
export function CodeQuestion({
  questionId,
  language,
  starterCode,
  testCaseNames,
  onSubmit,
  isSubmitting,
}: {
  questionId: string;
  language: "python" | "javascript";
  starterCode: string | null;
  testCaseNames: string[];
  onSubmit: (source: string) => void;
  isSubmitting: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [source, setSource] = useState(starterCode ?? "");
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<SandboxRunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Stable language extension
  const langExt = useMemo(
    () => (language === "python" ? python() : javascript()),
    [language],
  );

  useEffect(() => {
    if (!containerRef.current) return;
    if (viewRef.current) return; // already mounted

    const themeCompartment = new Compartment();
    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        setSource(update.state.doc.toString());
      }
    });

    const view = new EditorView({
      state: EditorState.create({
        doc: starterCode ?? "",
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          history(),
          langExt,
          themeCompartment.of(oneDark),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          updateListener,
          EditorView.theme({
            "&": { fontSize: "13px", height: "260px" },
            ".cm-scroller": { fontFamily: "ui-monospace, monospace" },
          }),
        ],
      }),
      parent: containerRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Intentionally only mount once — language is fixed per question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runTests() {
    setRunning(true);
    setError(null);
    setRunResult(null);
    try {
      const res = await fetch("/api/student/sandbox/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          questionId,
          language,
          source,
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        setError(text || `Run failed (HTTP ${res.status})`);
        return;
      }
      const data = (await res.json()) as SandboxRunResult;
      setRunResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className="overflow-hidden rounded-lg border border-border/60"
      />

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={runTests}
          disabled={running || isSubmitting || source.trim().length === 0}
          className="gap-1.5"
        >
          {running ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          Run tests
        </Button>
        <span className="text-xs text-muted-foreground">
          {testCaseNames.length} test{testCaseNames.length === 1 ? "" : "s"}
        </span>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {runResult && (
        <div className="rounded-lg border border-border/60 bg-card px-3 py-2 space-y-1.5">
          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
            Test results · {runResult.testResults.filter((r) => r.passed).length}/
            {runResult.testResults.length} passing · {runResult.runtimeMs}ms
          </p>
          {runResult.testResults.map((r) => (
            <div
              key={r.name}
              className={cn(
                "flex items-start gap-2 text-xs px-2 py-1 rounded",
                r.passed
                  ? "bg-emerald-50/40 dark:bg-emerald-950/10"
                  : "bg-rose-50/40 dark:bg-rose-950/10",
              )}
            >
              {r.passed ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-rose-500 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <p className="font-medium">{r.name}</p>
                {!r.passed && r.errorMessage && (
                  <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                    {r.errorMessage}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Button
        size="lg"
        onClick={() => onSubmit(source)}
        disabled={isSubmitting || source.trim().length === 0}
        className="w-full rounded-xl font-bold text-base"
      >
        {isSubmitting ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          "Submit answer"
        )}
      </Button>
    </div>
  );
}
