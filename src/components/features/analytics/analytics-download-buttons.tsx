"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  courseId: string;
}

export function AnalyticsDownloadButtons({ courseId }: Props) {
  const [loadingReport, setLoadingReport] = useState(false);
  const [loadingGrades, setLoadingGrades] = useState(false);

  async function downloadReport() {
    setLoadingReport(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: "csv" }),
      });
      if (!res.ok) throw new Error("Failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `course-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Report downloaded");
    } catch {
      toast.error("Failed to generate report");
    } finally {
      setLoadingReport(false);
    }
  }

  async function downloadGrades() {
    setLoadingGrades(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/grades`);
      if (!res.ok) throw new Error("Failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `grades.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Grades exported");
    } catch {
      toast.error("Failed to export grades");
    } finally {
      setLoadingGrades(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={downloadReport} disabled={loadingReport}>
        {loadingReport ? (
          <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
        ) : (
          <Download className="mr-2 h-3.5 w-3.5" />
        )}
        Download report
      </Button>
      <Button variant="outline" size="sm" onClick={downloadGrades} disabled={loadingGrades}>
        {loadingGrades ? (
          <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
        ) : (
          <FileSpreadsheet className="mr-2 h-3.5 w-3.5" />
        )}
        Export grades
      </Button>
    </>
  );
}
