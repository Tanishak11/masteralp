"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, TrendingUp, Users, Target, BarChart3 } from "lucide-react";

interface Stats {
  totalAttempts: number;
  uniqueStudents: number;
  avgScore: number | null;
  highScore: number | null;
  lowScore: number | null;
  distribution: { label: string; count: number; color: string }[];
}

export function AssessmentQuickStats({
  courseId,
  assessmentId,
}: {
  courseId: string;
  assessmentId: string;
}) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/courses/${courseId}/assessments/${assessmentId}/stats`
      );
      if (res.ok) {
        setStats(await res.json());
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [courseId, assessmentId]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading analytics...
      </div>
    );
  }

  if (!stats || stats.totalAttempts === 0) return null;

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-medium flex items-center gap-2">
        <BarChart3 className="h-4 w-4" />
        Performance snapshot
      </h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="pt-4 pb-3 px-4">
            <div className="flex items-center gap-2 mb-1">
              <Users className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-xl font-semibold">{stats.uniqueStudents}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3 px-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Avg. score</span>
            </div>
            <p className="text-xl font-semibold">
              {stats.avgScore != null ? `${Math.round(stats.avgScore)}%` : "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3 px-4">
            <div className="flex items-center gap-2 mb-1">
              <Target className="h-3.5 w-3.5 text-emerald-500" />
              <span className="text-xs text-muted-foreground">High</span>
            </div>
            <p className="text-xl font-semibold">
              {stats.highScore != null ? `${Math.round(stats.highScore)}%` : "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3 px-4">
            <div className="flex items-center gap-2 mb-1">
              <Target className="h-3.5 w-3.5 text-red-500" />
              <span className="text-xs text-muted-foreground">Low</span>
            </div>
            <p className="text-xl font-semibold">
              {stats.lowScore != null ? `${Math.round(stats.lowScore)}%` : "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      {stats.distribution.length > 0 && (
        <div className="flex items-end gap-1.5 h-16">
          {stats.distribution.map((bucket) => {
            const maxCount = Math.max(...stats.distribution.map((d) => d.count), 1);
            const height = Math.max((bucket.count / maxCount) * 100, 4);
            return (
              <div key={bucket.label} className="flex-1 flex flex-col items-center gap-1">
                <div
                  className="w-full rounded-t-sm transition-all"
                  style={{ height: `${height}%`, backgroundColor: bucket.color }}
                />
                <span className="text-[10px] text-muted-foreground">{bucket.label}</span>
                {bucket.count > 0 && (
                  <Badge variant="secondary" className="text-[10px] px-1 py-0">
                    {bucket.count}
                  </Badge>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
