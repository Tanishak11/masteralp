import { z } from "zod/v4";
import { db } from "@/lib/db";
import { defineTool } from "./registry";

/**
 * Surface the student's upcoming work in this course over the next N days:
 *   - Assignments with a `dueAt` in the window (PUBLISHED status only).
 *   - Syllabus key dates that are graded deliverables (exam / project / etc).
 *
 * Used by the master tutor when the student asks "what's due this week",
 * "when's the midterm", "what should I focus on tonight". Returns a flat
 * timeline sorted by date so the model can reason about ordering without
 * juggling two arrays.
 *
 * Submission status is included for assignments so the agent can
 * differentiate between "due in 3 days, not started" and "due in 3 days,
 * already turned in".
 */
export const getUpcomingWorkTool = defineTool(
  "get_upcoming_work",
  "Get the student's assignments and graded deliverables coming up in the course over the next N days (default 14). Includes due dates, submission status for assignments, and grade weight for deliverables.",
  z.object({
    /// Days into the future to look. Capped at 60 — anything beyond that
    /// stops being actionable for a tutor conversation.
    days: z.number().int().min(1).max(60).optional(),
  }),
  async ({ days = 14 }, ctx) => {
    if (!ctx.courseId) {
      return { error: "no_course_in_context" } as const;
    }

    const now = new Date();
    const horizon = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    // Resolve the course's active syllabus once so we can scope key dates
    // without reading every revision in the database.
    const syllabus = await db.syllabus.findFirst({
      where: { courseId: ctx.courseId },
      select: { id: true },
      orderBy: { createdAt: "desc" },
    });

    const [assignments, keyDates, mySubmissions] = await Promise.all([
      db.assignment.findMany({
        where: {
          courseId: ctx.courseId,
          status: "PUBLISHED",
          dueAt: { gte: now, lte: horizon },
        },
        select: {
          id: true,
          title: true,
          dueAt: true,
          mode: true,
          chatEnabled: true,
        },
        orderBy: { dueAt: "asc" },
        take: 25,
      }),
      syllabus
        ? db.syllabusKeyDate.findMany({
            where: {
              syllabusId: syllabus.id,
              isGraded: true,
              date: { gte: now, lte: horizon },
            },
            select: {
              id: true,
              type: true,
              title: true,
              date: true,
              gradeWeight: true,
              weightDisplay: true,
              estimatedHours: true,
            },
            orderBy: { date: "asc" },
            take: 25,
          })
        : Promise.resolve([] as never[]),
      // Pull the student's own submissions for the assignments we'll surface,
      // so the agent can say "you already submitted X" instead of nagging.
      db.assignmentSubmission.findMany({
        where: {
          submitterId: ctx.studentId,
          assignment: {
            courseId: ctx.courseId,
            status: "PUBLISHED",
            dueAt: { gte: now, lte: horizon },
          },
        },
        select: {
          assignmentId: true,
          status: true,
          submittedAt: true,
        },
      }),
    ]);

    const submissionByAssignmentId = new Map(
      mySubmissions.map((s) => [s.assignmentId, s]),
    );

    const items = [
      ...assignments.map((a) => {
        const sub = submissionByAssignmentId.get(a.id);
        return {
          kind: "assignment" as const,
          id: a.id,
          title: a.title,
          due: a.dueAt!.toISOString(),
          mode: a.mode,
          submission: sub
            ? {
                status: sub.status,
                submittedAt: sub.submittedAt.toISOString(),
              }
            : null,
        };
      }),
      ...keyDates.map((k) => ({
        kind: "deliverable" as const,
        id: k.id,
        title: k.title,
        due: k.date.toISOString(),
        type: k.type,
        gradeWeight: k.gradeWeight,
        weightDisplay: k.weightDisplay,
        estimatedHours: k.estimatedHours,
      })),
    ].sort((a, b) => a.due.localeCompare(b.due));

    return {
      windowDays: days,
      now: now.toISOString(),
      items,
    };
  },
);
