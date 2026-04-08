"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sparkles, Loader2, RefreshCcw } from "lucide-react";

interface Props {
  courseId: string;
  courseName: string;
  studentCount: number;
  avgScore: number;
  misconceptionConcepts: string[];
  weakTopics: string[];
  atRiskStudentCount: number;
}

export function AiCourseSummary({
  courseId,
  courseName,
  studentCount,
  avgScore,
  misconceptionConcepts,
  weakTopics,
  atRiskStudentCount,
}: Props) {
  const [summary, setSummary] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function generateSummary() {
    setLoading(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/summary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseName,
          studentCount,
          avgScore,
          misconceptionConcepts,
          weakTopics,
          atRiskStudentCount,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setSummary(data.summary);
    } catch {
      setSummary("Unable to generate summary. Check your AI configuration.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-medium flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-500" />
            AI course summary
          </CardTitle>
          {summary && (
            <Button variant="ghost" size="sm" onClick={generateSummary} disabled={loading}>
              <RefreshCcw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!summary && !loading && (
          <div className="text-center py-4">
            <p className="text-sm text-muted-foreground mb-3">
              Get an AI-generated overview of class performance, patterns, and recommendations.
            </p>
            <Button variant="outline" size="sm" onClick={generateSummary}>
              <Sparkles className="mr-2 h-3.5 w-3.5" />
              Generate summary
            </Button>
          </div>
        )}
        {loading && (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground mr-2" />
            <span className="text-sm text-muted-foreground">Analyzing class data...</span>
          </div>
        )}
        {summary && !loading && (
          <p className="text-sm leading-relaxed text-muted-foreground">{summary}</p>
        )}
      </CardContent>
    </Card>
  );
}
