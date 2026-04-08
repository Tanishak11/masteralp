import { db } from "@/lib/db";
import { getCourseAnalytics } from "@/lib/services/analytics";
import { logEvent } from "@/lib/services/events";

export interface CourseReportData {
  course: { title: string; code: string; term: string };
  generatedAt: string;
  enrollmentCount: number;
  assessmentCount: number;
  attemptCount: number;
  avgScore: number | null;
  distribution: Record<string, number>;
  topicData: { name: string; mastery: number; responses: number }[];
  atRiskStudents: { name: string; avg: number }[];
  confidenceSignals: {
    mastery: number;
    unstable: number;
    misconception: number;
    knowledgeGap: number;
  };
  misconceptionAlerts: { conceptName: string; count: number }[];
}

export async function generateCourseReport(
  courseId: string,
  generatedBy: string
): Promise<CourseReportData> {
  const course = await db.course.findUniqueOrThrow({
    where: { id: courseId },
    select: { title: true, code: true, term: true },
  });

  const analytics = await getCourseAnalytics(courseId);

  const report: CourseReportData = {
    course,
    generatedAt: new Date().toISOString(),
    enrollmentCount: analytics.enrollmentCount,
    assessmentCount: analytics.assessmentCount,
    attemptCount: analytics.attemptCount,
    avgScore: analytics.avgScore,
    distribution: analytics.distribution,
    topicData: analytics.topicData,
    atRiskStudents: analytics.atRiskStudents,
    confidenceSignals: analytics.confidenceSignals,
    misconceptionAlerts: analytics.misconceptionAlerts.map((a) => ({
      conceptName: a.conceptName,
      count: a.count,
    })),
  };

  await db.report.create({
    data: {
      generatedBy,
      courseId,
      type: "COURSE_SUMMARY",
      data: JSON.parse(JSON.stringify(report)),
    },
  });

  await logEvent({
    type: "INTEGRATION_SYNCED",
    userId: generatedBy,
    courseId,
    payload: { reportType: "COURSE_SUMMARY", action: "report_generated" },
  });

  return report;
}

export async function getReportsForCourse(courseId: string) {
  return db.report.findMany({
    where: { courseId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
}

export function formatReportAsCsv(report: CourseReportData): string {
  const lines: string[] = [];
  lines.push(`Course Report: ${report.course.code} - ${report.course.title}`);
  lines.push(`Term: ${report.course.term}`);
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push("");
  lines.push("Summary");
  lines.push(`Enrollment,${report.enrollmentCount}`);
  lines.push(`Assessments,${report.assessmentCount}`);
  lines.push(`Graded Attempts,${report.attemptCount}`);
  lines.push(`Average Score,${report.avgScore ?? "N/A"}`);
  lines.push("");

  lines.push("Score Distribution");
  lines.push("Range,Count");
  for (const [range, count] of Object.entries(report.distribution)) {
    lines.push(`${range},${count}`);
  }
  lines.push("");

  lines.push("Confidence Signal Breakdown");
  lines.push("Signal,Count");
  lines.push(`Mastery (Confident + Correct),${report.confidenceSignals.mastery}`);
  lines.push(`Unstable (Correct + Unsure),${report.confidenceSignals.unstable}`);
  lines.push(`Misconception (Confident + Wrong),${report.confidenceSignals.misconception}`);
  lines.push(`Knowledge Gap (Unsure + Wrong),${report.confidenceSignals.knowledgeGap}`);
  lines.push("");

  lines.push("Topic Performance");
  lines.push("Topic,Mastery %,Responses");
  for (const t of report.topicData) {
    lines.push(`"${t.name}",${t.mastery},${t.responses}`);
  }
  lines.push("");

  if (report.atRiskStudents.length > 0) {
    lines.push("At-Risk Students");
    lines.push("Name,Average %");
    for (const s of report.atRiskStudents) {
      lines.push(`"${s.name}",${s.avg}`);
    }
    lines.push("");
  }

  if (report.misconceptionAlerts.length > 0) {
    lines.push("Misconception Alerts");
    lines.push("Concept,Affected Students");
    for (const a of report.misconceptionAlerts) {
      lines.push(`"${a.conceptName}",${a.count}`);
    }
  }

  return lines.join("\n");
}
