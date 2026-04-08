"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  Loader2,
  Copy,
  Check,
  Eye,
  EyeOff,
  RefreshCw,
  Bot,
  Key,
  Terminal,
  BookOpen,
  Users,
  BarChart3,
  Search,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface MCPConfig {
  apiKey: string | null;
  endpointUrl: string;
  tools: { name: string; description: string }[];
  connected: boolean;
}

const TOOL_ICONS: Record<string, typeof Bot> = {
  get_course_overview: BookOpen,
  get_student_mastery: BarChart3,
  get_assessment_results: BarChart3,
  get_at_risk_students: Users,
  search_content: Search,
};

export function MCPConnectionDialog({ open, onOpenChange }: Props) {
  const [config, setConfig] = useState<MCPConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [step, setStep] = useState<"setup" | "configure">("setup");

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/mcp/connection");
      if (res.ok) {
        const data = await res.json();
        setConfig(data);
        if (data.connected) setStep("configure");
      }
    } catch {
      // will show setup step
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) loadConfig();
  }, [open, loadConfig]);

  async function handleGenerate() {
    setGenerating(true);
    try {
      const res = await fetch("/api/mcp/connection", { method: "POST" });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setConfig(data);
      setStep("configure");
      setShowKey(true);
      toast.success("MCP connection created");
    } catch {
      toast.error("Failed to create MCP connection");
    } finally {
      setGenerating(false);
    }
  }

  async function handleRegenerate() {
    setGenerating(true);
    try {
      const res = await fetch("/api/mcp/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate: true }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setConfig(data);
      setShowKey(true);
      toast.success("API key regenerated");
    } catch {
      toast.error("Failed to regenerate key");
    } finally {
      setGenerating(false);
    }
  }

  async function handleRevoke() {
    setRevoking(true);
    try {
      const res = await fetch("/api/mcp/connection", { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
      setConfig(null);
      setStep("setup");
      toast.success("MCP connection revoked");
    } catch {
      toast.error("Failed to revoke connection");
    } finally {
      setRevoking(false);
    }
  }

  function copyToClipboard(text: string, field: string) {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopiedField(null), 2000);
  }

  function handleClose(open: boolean) {
    if (!open) {
      setShowKey(false);
    }
    onOpenChange(open);
  }

  const maskedKey = config?.apiKey
    ? config.apiKey.slice(0, 10) + "••••••••" + config.apiKey.slice(-4)
    : "";

  const cursorConfig = config
    ? JSON.stringify(
        {
          mcpServers: {
            atlas: {
              url: config.endpointUrl,
              headers: {
                Authorization: `Bearer ${config.apiKey ?? "YOUR_API_KEY"}`,
              },
            },
          },
        },
        null,
        2
      )
    : "";

  const claudeConfig = config
    ? JSON.stringify(
        {
          mcpServers: {
            atlas: {
              command: "npx",
              args: [
                "-y",
                "mcp-remote",
                config.endpointUrl,
                "--header",
                `Authorization: Bearer ${config.apiKey ?? "YOUR_API_KEY"}`,
              ],
            },
          },
        },
        null,
        2
      )
    : "";

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bot className="h-4 w-4" />
            MCP Server Connection
          </DialogTitle>
          <DialogDescription>
            Connect AI assistants to your Atlas data via the Model Context Protocol.
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {!loading && step === "setup" && (
          <div className="space-y-4">
            <div className="rounded-lg border p-4 space-y-3">
              <h3 className="text-sm font-medium">What is MCP?</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                The Model Context Protocol lets AI assistants like Cursor, Claude Desktop,
                and custom agents read your course data, check student mastery,
                and access assessment results — all through a secure, authenticated API.
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium">Available tools</h3>
              <div className="grid gap-2">
                {[
                  { name: "get_course_overview", desc: "Course info, student count, average scores" },
                  { name: "get_student_mastery", desc: "Per-concept mastery levels for a student" },
                  { name: "get_assessment_results", desc: "Score distributions and pass rates" },
                  { name: "get_at_risk_students", desc: "Students needing intervention" },
                  { name: "search_content", desc: "Search courses and assessments" },
                ].map((tool) => {
                  const Icon = TOOL_ICONS[tool.name] ?? Bot;
                  return (
                    <div key={tool.name} className="flex items-center gap-3 rounded-md border p-2.5">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium font-mono">{tool.name}</p>
                        <p className="text-[11px] text-muted-foreground">{tool.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <Button onClick={handleGenerate} disabled={generating} className="w-full">
              {generating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Key className="mr-2 h-4 w-4" />
              )}
              Generate API key &amp; enable MCP
            </Button>
          </div>
        )}

        {!loading && step === "configure" && config && (
          <div className="space-y-5">
            {/* API Key */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Key className="h-3.5 w-3.5" />
                API Key
              </Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    readOnly
                    value={showKey ? (config.apiKey ?? "") : maskedKey}
                    className="h-9 font-mono text-xs pr-8"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyToClipboard(config.apiKey ?? "", "key")}
                >
                  {copiedField === "key" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>

            {/* Endpoint */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5" />
                Endpoint URL
              </Label>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={config.endpointUrl}
                  className="h-9 font-mono text-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyToClipboard(config.endpointUrl, "url")}
                >
                  {copiedField === "url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>

            {/* Config snippets */}
            <div className="space-y-3">
              <Label>Quick setup</Label>

              {/* Cursor */}
              <Card>
                <CardContent className="py-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium">Cursor IDE</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 text-xs"
                      onClick={() => copyToClipboard(cursorConfig, "cursor")}
                    >
                      {copiedField === "cursor" ? <Check className="mr-1 h-3 w-3" /> : <Copy className="mr-1 h-3 w-3" />}
                      Copy
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Add to <code className="bg-muted px-1 rounded">.cursor/mcp.json</code> in your project:
                  </p>
                  <pre className="text-[11px] font-mono bg-muted/50 rounded-md p-2.5 overflow-x-auto whitespace-pre">
                    {cursorConfig}
                  </pre>
                </CardContent>
              </Card>

              {/* Claude Desktop */}
              <Card>
                <CardContent className="py-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium">Claude Desktop</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 text-xs"
                      onClick={() => copyToClipboard(claudeConfig, "claude")}
                    >
                      {copiedField === "claude" ? <Check className="mr-1 h-3 w-3" /> : <Copy className="mr-1 h-3 w-3" />}
                      Copy
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Add to <code className="bg-muted px-1 rounded">claude_desktop_config.json</code>:
                  </p>
                  <pre className="text-[11px] font-mono bg-muted/50 rounded-md p-2.5 overflow-x-auto whitespace-pre">
                    {claudeConfig}
                  </pre>
                </CardContent>
              </Card>

              {/* Generic */}
              <Card>
                <CardContent className="py-3 space-y-2">
                  <p className="text-xs font-medium">Any HTTP client</p>
                  <pre className="text-[11px] font-mono bg-muted/50 rounded-md p-2.5 overflow-x-auto whitespace-pre">{`curl ${config.endpointUrl} \\
  -H "Authorization: Bearer \${API_KEY}" \\
  -H "Content-Type: application/json" \\
  -d '{"method":"tools/list","params":{}}'`}</pre>
                </CardContent>
              </Card>
            </div>

            {/* Available tools */}
            <div className="space-y-2">
              <Label>Available tools ({config.tools.length})</Label>
              <div className="grid gap-1.5">
                {config.tools.map((tool) => {
                  const Icon = TOOL_ICONS[tool.name] ?? Bot;
                  return (
                    <div key={tool.name} className="flex items-center gap-2.5 rounded border p-2">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div>
                        <p className="text-xs font-mono font-medium">{tool.name}</p>
                        <p className="text-[11px] text-muted-foreground">{tool.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2 border-t">
              <Button
                size="sm"
                variant="outline"
                onClick={handleRegenerate}
                disabled={generating}
              >
                {generating ? (
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="mr-2 h-3.5 w-3.5" />
                )}
                Regenerate key
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={handleRevoke}
                disabled={revoking}
              >
                {revoking ? (
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <AlertTriangle className="mr-2 h-3.5 w-3.5" />
                )}
                Revoke access
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
