"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
    }
  | { role: "tool"; tool_call_id: string; content: string };

type ToolCall = {
  name: string;
  args: unknown;
  durationMs: number;
  isError: boolean;
};

export type TraceDetailProps = {
  agentId: string;
  promptVersion: string;
  modelUsed: string;
  capturedAt: string;
  inputTokens: number;
  outputTokens: number;
  systemPrompt: string;
  messages: ChatMessage[];
  toolCalls: ToolCall[];
  finalOutput: unknown;
};

/**
 * Inline (non-overlay) trace inspector. Keeps the rendering logic on one
 * page so the /ops trace browser can compose it however it wants.
 */
export function TraceDetailDrawer(props: TraceDetailProps) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            {props.agentId}
            <Badge variant="outline" className="text-[10px]">
              {props.modelUsed}
            </Badge>
            <Badge variant="outline" className="text-[10px]">
              {props.promptVersion}
            </Badge>
            <span className="text-xs text-muted-foreground ml-auto">
              {new Date(props.capturedAt).toLocaleString()} · in {props.inputTokens}/out {props.outputTokens}
            </span>
          </CardTitle>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xs">System prompt</CardTitle>
        </CardHeader>
        <CardContent>
          <pre className="whitespace-pre-wrap text-[11px] font-mono leading-relaxed text-muted-foreground">
            {props.systemPrompt}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xs">Messages ({props.messages.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {props.messages.map((m, i) => (
            <div key={i} className="border-l-2 border-muted pl-3">
              <p className="text-[10px] uppercase font-semibold text-muted-foreground mb-1">
                {m.role}
                {"tool_call_id" in m ? ` · ${m.tool_call_id}` : ""}
              </p>
              <pre className="whitespace-pre-wrap text-[11px] font-mono leading-relaxed">
                {typeof (m as { content?: unknown }).content === "string"
                  ? ((m as { content: string }).content || "(empty)")
                  : "(non-string content)"}
              </pre>
              {"tool_calls" in m && m.tool_calls && m.tool_calls.length > 0 && (
                <div className="mt-2 space-y-1">
                  {m.tool_calls.map((tc) => (
                    <div key={tc.id} className="text-[10px] font-mono text-amber-400">
                      → {tc.function.name}({tc.function.arguments})
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xs">
            Tool calls ({props.toolCalls.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {props.toolCalls.length === 0 ? (
            <p className="text-xs text-muted-foreground">No tool calls.</p>
          ) : (
            <ul className="space-y-1 text-[11px] font-mono">
              {props.toolCalls.map((c, i) => (
                <li key={i} className={c.isError ? "text-destructive" : ""}>
                  {c.name} · {c.durationMs}ms{c.isError ? " · error" : ""}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xs">Final output</CardTitle>
        </CardHeader>
        <CardContent>
          <pre className="whitespace-pre-wrap text-[11px] font-mono leading-relaxed">
            {JSON.stringify(props.finalOutput, null, 2)}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
