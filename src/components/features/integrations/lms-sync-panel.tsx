"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Users, GraduationCap, CheckCircle2, BookOpen, Unplug } from "lucide-react";
import { toast } from "sonner";

interface Props {
  courseId: string;
}

interface SyncStatus {
  connected: boolean;
  canvasCourseId?: string;
  lastSyncAt?: string;
}

export function LmsSyncPanel({ courseId }: Props) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState<"roster" | "grades" | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/lms/connect");
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
      }
    } catch {
      // not connected
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  async function handleSync(action: "roster" | "grades") {
    setSyncing(action);
    try {
      const res = await fetch("/api/integrations/lms/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, courseId }),
      });
      const data = await res.json();
      if (res.ok) {
        if (action === "roster") {
          toast.success(`Roster synced: ${data.created ?? 0} added, ${data.matched ?? 0} matched`);
        } else {
          toast.success(`Grades pushed: ${data.synced ?? 0} synced`);
        }
      } else {
        toast.error(data.error || "Sync failed");
      }
    } catch {
      toast.error("Sync failed");
    } finally {
      setSyncing(null);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="py-6 flex items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (!status?.connected) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium flex items-center gap-2">
            <BookOpen className="h-4 w-4" />
            Canvas LMS
          </CardTitle>
          <CardDescription>
            Connect your Canvas LMS to import rosters and push grades.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3 rounded-lg border border-dashed p-4 text-center">
            <Unplug className="h-5 w-5 text-muted-foreground shrink-0" />
            <p className="text-sm text-muted-foreground">
              Not connected. Set up Canvas integration in{" "}
              <a href="/admin/integrations" className="text-primary hover:underline font-medium">
                Admin → Integrations
              </a>
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <BookOpen className="h-4 w-4" />
              Canvas LMS
            </CardTitle>
            <CardDescription>Sync rosters and push grades for this course.</CardDescription>
          </div>
          <Badge variant="outline" className="text-xs">
            <CheckCircle2 className="mr-1 h-3 w-3 text-green-500" />
            Connected
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            variant="outline"
            className="justify-start h-auto py-2.5"
            disabled={!!syncing}
            onClick={() => handleSync("roster")}
          >
            {syncing === "roster" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Users className="mr-2 h-4 w-4" />
            )}
            <span className="text-sm">Sync roster</span>
          </Button>
          <Button
            variant="outline"
            className="justify-start h-auto py-2.5"
            disabled={!!syncing}
            onClick={() => handleSync("grades")}
          >
            {syncing === "grades" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <GraduationCap className="mr-2 h-4 w-4" />
            )}
            <span className="text-sm">Push grades</span>
          </Button>
        </div>
        {status.lastSyncAt && (
          <p className="text-[11px] text-muted-foreground">
            Last sync: {new Date(status.lastSyncAt).toLocaleString()}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
