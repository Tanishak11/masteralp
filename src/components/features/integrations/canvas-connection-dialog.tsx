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
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Loader2,
  CheckCircle2,
  BookOpen,
  Key,
  ExternalLink,
  RefreshCw,
  Users,
  ArrowRight,
  GraduationCap,
} from "lucide-react";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ConnectionStatus {
  connected: boolean;
  status?: string;
  canvasUrl?: string;
  canvasCourseId?: string;
  lastSyncAt?: string;
  recentSyncs?: { id: string; type: string; status: string; startedAt: string; completedAt?: string }[];
}

interface CanvasCourse {
  id: string;
  name: string;
  code: string;
  students: number;
}

type Step = "method" | "credentials" | "courses" | "connected";

export function CanvasConnectionDialog({ open, onOpenChange }: Props) {
  const [step, setStep] = useState<Step>("method");
  const [mode, setMode] = useState<"oauth" | "token">("token");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [canvasCourses, setCanvasCourses] = useState<CanvasCourse[]>([]);
  const [selectedCanvasCourse, setSelectedCanvasCourse] = useState<string>("");

  const [canvasUrl, setCanvasUrl] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/lms/connect");
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
        if (data.connected) {
          setStep("connected");
          if (data.canvasUrl) setCanvasUrl(data.canvasUrl);
        }
      }
    } catch {
      // not connected
    }
  }, []);

  useEffect(() => {
    if (open) {
      setLoading(true);
      loadStatus().finally(() => setLoading(false));
    }
  }, [open, loadStatus]);

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      const body =
        mode === "token"
          ? { mode: "token", canvasUrl, accessToken }
          : { canvasUrl, clientId, clientSecret };

      const res = await fetch("/api/integrations/lms/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error || "Connection failed");
        setLoading(false);
        return;
      }

      const data = await res.json();

      if (data.authUrl) {
        window.location.href = data.authUrl;
        return;
      }

      toast.success("Canvas connected");
      setStep("courses");
      await loadCanvasCourses();
    } catch {
      toast.error("Failed to connect to Canvas");
    } finally {
      setLoading(false);
    }
  }

  async function loadCanvasCourses() {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/lms/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "courses" }),
      });
      if (res.ok) {
        const data = await res.json();
        setCanvasCourses(data.courses || []);
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to fetch Canvas courses");
      }
    } catch {
      toast.error("Failed to fetch Canvas courses");
    } finally {
      setLoading(false);
    }
  }

  async function handleMapCourse() {
    if (!selectedCanvasCourse) return;
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/lms/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "map_course", canvasCourseId: selectedCanvasCourse }),
      });
      if (res.ok) {
        toast.success("Canvas course mapped");
        setStep("connected");
        await loadStatus();
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to map course");
      }
    } catch {
      toast.error("Mapping failed");
    } finally {
      setLoading(false);
    }
  }

  function handleClose(isOpen: boolean) {
    if (!isOpen && !status?.connected) {
      setStep("method");
      setCanvasUrl("");
      setAccessToken("");
      setClientId("");
      setClientSecret("");
    }
    onOpenChange(isOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="h-4 w-4" />
            Canvas LMS Integration
          </DialogTitle>
          <DialogDescription>
            {step === "method" && "Connect your Canvas LMS to sync rosters and push grades."}
            {step === "credentials" && "Enter your Canvas instance details."}
            {step === "courses" && "Select a Canvas course to link with Atlas."}
            {step === "connected" && "Your Canvas LMS is connected."}
          </DialogDescription>
        </DialogHeader>

        {loading && step !== "credentials" && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {/* Step 1: Choose connection method */}
        {!loading && step === "method" && (
          <div className="space-y-4">
            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => { setMode("token"); setStep("credentials"); }}
                className="group flex items-start gap-4 rounded-lg border p-4 text-left transition-colors hover:border-primary/50 hover:bg-muted/50"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-900/30">
                  <Key className="h-5 w-5 text-emerald-600" />
                </div>
                <div>
                  <p className="text-sm font-medium">API Access Token</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Paste a personal access token from Canvas. Best for quick setup and development.
                  </p>
                  <Badge variant="secondary" className="mt-2 text-[10px]">Quick setup</Badge>
                </div>
                <ArrowRight className="h-4 w-4 mt-1 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>

              <button
                type="button"
                onClick={() => { setMode("oauth"); setStep("credentials"); }}
                className="group flex items-start gap-4 rounded-lg border p-4 text-left transition-colors hover:border-primary/50 hover:bg-muted/50"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/30">
                  <ExternalLink className="h-5 w-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-sm font-medium">OAuth2 (Institutional)</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Register Atlas as a Developer Key in Canvas admin. Recommended for production.
                  </p>
                  <Badge variant="secondary" className="mt-2 text-[10px]">Production</Badge>
                </div>
                <ArrowRight className="h-4 w-4 mt-1 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            </div>

            <p className="text-[11px] text-muted-foreground text-center">
              Both methods sync securely over HTTPS. Credentials are encrypted at rest.
            </p>
          </div>
        )}

        {/* Step 2: Enter credentials */}
        {step === "credentials" && (
          <form onSubmit={handleConnect} className="space-y-4">
            <div className="space-y-2">
              <Label>Canvas Instance URL</Label>
              <Input
                type="url"
                placeholder="https://your-school.instructure.com"
                value={canvasUrl}
                onChange={(e) => setCanvasUrl(e.target.value)}
                required
              />
              <p className="text-[11px] text-muted-foreground">
                The base URL of your Canvas instance, without trailing slash.
              </p>
            </div>

            {mode === "token" ? (
              <div className="space-y-2">
                <Label>Personal Access Token</Label>
                <Input
                  type="password"
                  placeholder="Enter your Canvas API token"
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Generate at Canvas → Account → Settings → New Access Token.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label>Client ID</Label>
                  <Input
                    placeholder="Developer Key client ID"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Client Secret</Label>
                  <Input
                    type="password"
                    placeholder="Developer Key client secret"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    required
                  />
                </div>
                <div className="rounded-lg border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/50 p-3">
                  <p className="text-xs text-blue-800 dark:text-blue-300">
                    You&apos;ll be redirected to Canvas to authorize Atlas. The redirect URI is:{" "}
                    <code className="bg-blue-100 dark:bg-blue-900 px-1 rounded text-[11px]">
                      {typeof window !== "undefined" ? window.location.origin : ""}/api/integrations/lms/callback
                    </code>
                  </p>
                </div>
              </>
            )}

            <div className="flex justify-between">
              <Button type="button" variant="ghost" onClick={() => setStep("method")}>
                Back
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : mode === "oauth" ? (
                  <ExternalLink className="mr-2 h-4 w-4" />
                ) : (
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                )}
                {mode === "oauth" ? "Authorize with Canvas" : "Connect"}
              </Button>
            </div>
          </form>
        )}

        {/* Step 3: Map Canvas course */}
        {!loading && step === "courses" && (
          <div className="space-y-4">
            {canvasCourses.length === 0 ? (
              <div className="text-center py-6">
                <GraduationCap className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">No courses found in your Canvas account.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={loadCanvasCourses}>
                  <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
                </Button>
              </div>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  Select which Canvas course to sync with Atlas. You can change this later.
                </p>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {canvasCourses.map((course) => (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => setSelectedCanvasCourse(course.id)}
                      className={`w-full flex items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                        selectedCanvasCourse === course.id
                          ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                          : "hover:border-muted-foreground/30 hover:bg-muted/50"
                      }`}
                    >
                      <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{course.name}</p>
                        <p className="text-[11px] text-muted-foreground">{course.code}</p>
                      </div>
                      <Badge variant="outline" className="text-[10px] shrink-0">
                        <Users className="mr-1 h-3 w-3" />
                        {course.students}
                      </Badge>
                    </button>
                  ))}
                </div>
                <div className="flex justify-between pt-2">
                  <Button variant="ghost" onClick={() => { setStep("connected"); }}>
                    Skip for now
                  </Button>
                  <Button onClick={handleMapCourse} disabled={!selectedCanvasCourse || loading}>
                    {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Link course
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Step 4: Connected */}
        {!loading && step === "connected" && status?.connected && (
          <div className="space-y-5">
            <div className="flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950/50 p-4">
              <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
              <div>
                <p className="text-sm font-medium text-green-800 dark:text-green-300">Connected to Canvas</p>
                <p className="text-xs text-green-600 dark:text-green-400">{status.canvasUrl}</p>
              </div>
            </div>

            {status.canvasCourseId && (
              <Card>
                <CardContent className="py-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">Mapped course</span>
                    </div>
                    <Badge variant="outline" className="text-xs font-mono">
                      ID: {status.canvasCourseId}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardContent className="py-3">
                <div className="flex items-start gap-3">
                  <Users className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Sync rosters &amp; push grades</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Go to a course&apos;s <span className="font-medium">Settings</span> tab to sync its roster from Canvas or push grades to the Canvas gradebook.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {status.recentSyncs && status.recentSyncs.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Recent syncs
                </Label>
                <div className="space-y-1.5">
                  {status.recentSyncs.map((sync) => (
                    <div key={sync.id} className="flex items-center justify-between rounded border px-3 py-2">
                      <div className="flex items-center gap-2">
                        {sync.type === "ROSTER_SYNC" ? (
                          <Users className="h-3.5 w-3.5 text-muted-foreground" />
                        ) : (
                          <GraduationCap className="h-3.5 w-3.5 text-muted-foreground" />
                        )}
                        <span className="text-xs font-medium">
                          {sync.type === "ROSTER_SYNC" ? "Roster" : "Grades"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={sync.status === "COMPLETED" ? "default" : sync.status === "FAILED" ? "destructive" : "secondary"}
                          className="text-[10px]"
                        >
                          {sync.status.toLowerCase()}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(sync.startedAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t">
              <Button variant="outline" size="sm" onClick={() => { setStep("courses"); loadCanvasCourses(); }}>
                <RefreshCw className="mr-2 h-3.5 w-3.5" />
                Change course
              </Button>
              <Button variant="ghost" size="sm" onClick={() => handleClose(false)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
