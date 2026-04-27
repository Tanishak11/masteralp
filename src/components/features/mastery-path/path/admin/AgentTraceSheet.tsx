"use client";

import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock, Hash, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { AgentTrace } from "@/lib/agents/types";
import { translateTool } from "@/lib/agents/tool-labels";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
}

type TraceState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; trace: AgentTrace; generatedAt: string }
  | { kind: "error"; message: string };

/**
 * Staff-only drawer showing the raw AgentTrace recorded for the student's
 * current cached plan. Walks the persisted trace top-to-bottom: per-tool calls
 * with translated labels, durations, success/error markers, and expandable
 * argument JSON. Token usage at the bottom for cost attribution.
 *
 * Strips `studentId` from displayed args — staff already know whose trace
 * they're viewing, and it cuts visual noise.
 */
export function AgentTraceSheet({ open, onOpenChange, courseId }: Props) {
  const [state, setState] = useState<TraceState>({ kind: "idle" });

  useEffect(() => {
    if (!open || state.kind === "ready") return;
    let cancelled = false;
    (async () => {
      // Microtask boundary so the loading-state update doesn't fire
      // synchronously inside the effect body (react-hooks/set-state-in-effect).
      await Promise.resolve();
      if (cancelled) return;
      setState({ kind: "loading" });
      try {
        const res = await fetch(`/api/mastery-path/plan/trace?courseId=${encodeURIComponent(courseId)}`);
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (cancelled) return;
        if (!res.ok) {
          setState({
            kind: "error",
            message: typeof data.error === "string" ? data.error : `HTTP ${res.status}`,
          });
          return;
        }
        setState({
          kind: "ready",
          trace: data.trace as AgentTrace,
          generatedAt: String(data.generatedAt ?? ""),
        });
      } catch (err) {
        if (cancelled) return;
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, state.kind, courseId]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[min(96vw,560px)] sm:max-w-[560px] overflow-y-auto"
      >
        <SheetHeader>
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Hash className="h-3 w-3" />
            <span>Agent trace · staff</span>
          </div>
          <SheetTitle>Path Planner trace</SheetTitle>
          <SheetDescription>
            Read-only view of the cached plan&apos;s tool calls and token usage.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-3 px-4 pb-6">
          {state.kind === "loading" && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading trace…
            </div>
          )}

          {state.kind === "error" && (
            <div className="rounded-lg bg-rose-500/10 p-3 text-[12px] text-rose-300 ring-1 ring-rose-500/20">
              {state.message === "no trace cached"
                ? "No trace cached. Force-regenerate the plan and try again."
                : state.message}
            </div>
          )}

          {state.kind === "ready" && <TraceBody trace={state.trace} generatedAt={state.generatedAt} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function TraceBody({
  trace,
  generatedAt,
}: {
  trace: AgentTrace;
  generatedAt: string;
}) {
  const totalMs = (() => {
    const start = new Date(trace.startedAt).getTime();
    const end = new Date(trace.completedAt).getTime();
    return Number.isFinite(end - start) ? end - start : 0;
  })();

  return (
    <>
      <SummaryRow label="Agent" value={`${trace.agentId}`} />
      <SummaryRow
        label="Generated"
        value={generatedAt ? new Date(generatedAt).toLocaleString() : "—"}
      />
      <SummaryRow label="Duration" value={`${(totalMs / 1000).toFixed(2)}s`} icon={<Clock className="h-3 w-3" />} />
      <SummaryRow label="Turns" value={String(trace.turns)} />
      <SummaryRow label="Stop reason" value={trace.stopReason ?? "—"} />
      <SummaryRow
        label="Tokens"
        value={`${trace.inputTokens.toLocaleString()} in · ${trace.outputTokens.toLocaleString()} out`}
      />

      <div className="mt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        Tool calls ({trace.toolCalls.length})
      </div>

      {trace.toolCalls.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">No tool calls recorded.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {trace.toolCalls.map((call, idx) => (
            <ToolCallRow key={`${call.name}-${idx}`} call={call} index={idx + 1} />
          ))}
        </ul>
      )}
    </>
  );
}

function SummaryRow({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-foreground/5 px-3 py-1.5 text-[12px]">
      <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className="font-medium text-foreground/90">{value}</span>
    </div>
  );
}

function ToolCallRow({
  call,
  index,
}: {
  call: AgentTrace["toolCalls"][number];
  index: number;
}) {
  const [open, setOpen] = useState(false);
  const label = translateTool(call.name);

  // Strip studentId — staff know who they're looking at; it just clutters the
  // payload preview. Keep everything else as-is.
  const cleanedArgs = (() => {
    if (call.args == null || typeof call.args !== "object") return call.args;
    const rest: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(call.args as Record<string, unknown>)) {
      if (k !== "studentId") rest[k] = v;
    }
    return rest;
  })();

  return (
    <li
      className={cn(
        "rounded-md bg-foreground/5 ring-1 ring-foreground/10",
        call.isError && "ring-rose-500/40",
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left"
      >
        {open ? (
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-3 w-3 text-muted-foreground" />
        )}
        <span className="text-[10px] tabular-nums text-muted-foreground/80">
          {String(index).padStart(2, "0")}
        </span>
        {call.isError ? (
          <AlertTriangle className="h-3 w-3 text-rose-400" />
        ) : (
          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
        )}
        <span className="flex-1 text-[12px] font-medium text-foreground/90">
          {label.label}
        </span>
        <code className="text-[10px] font-mono text-muted-foreground/80">
          {call.name}
        </code>
        <span className="text-[10px] tabular-nums text-muted-foreground">
          {call.durationMs}ms
        </span>
      </button>
      {open && (
        <pre className="overflow-x-auto px-2.5 pb-2 text-[10px] leading-snug text-muted-foreground">
          {JSON.stringify(cleanedArgs, null, 2)}
        </pre>
      )}
    </li>
  );
}
