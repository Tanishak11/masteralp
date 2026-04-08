import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { session, userId } = authResult;

  const rl = rateLimit(`search:${userId}`, 30, 60_000);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  const role = session.user.role;

  if (!q || q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const results: { type: string; id: string; title: string; subtitle: string; href: string }[] = [];

  if (role === "PROFESSOR" || role === "TEACHING_ASSISTANT") {
    const [courses, students, assessments, materials] = await Promise.all([
      db.course.findMany({
        where: {
          professorId: userId,
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { code: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, title: true, code: true },
        take: 5,
      }),
      db.user.findMany({
        where: {
          role: "STUDENT",
          enrollments: { some: { course: { professorId: userId } } },
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, name: true, email: true },
        take: 5,
      }),
      db.assessment.findMany({
        where: {
          course: { professorId: userId },
          title: { contains: q, mode: "insensitive" },
        },
        select: { id: true, title: true, courseId: true, course: { select: { code: true } } },
        take: 5,
      }),
      db.material.findMany({
        where: {
          userId: userId,
          processingStatus: "READY",
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
            { moduleOrUnit: { contains: q, mode: "insensitive" } },
            { materialTopics: { some: { name: { contains: q, mode: "insensitive" } } } },
            { materialConcepts: { some: { name: { contains: q, mode: "insensitive" } } } },
          ],
        },
        select: { id: true, title: true, materialType: true, insight: { select: { contentCategory: true } } },
        take: 5,
      }),
    ]);

    for (const c of courses) {
      results.push({ type: "course", id: c.id, title: c.title, subtitle: c.code, href: `/professor/courses/${c.id}` });
    }
    for (const s of students) {
      results.push({ type: "student", id: s.id, title: s.name, subtitle: s.email, href: `/professor/students` });
    }
    for (const a of assessments) {
      results.push({ type: "assessment", id: a.id, title: a.title, subtitle: a.course.code, href: `/professor/courses/${a.courseId}/assessments/${a.id}` });
    }
    for (const m of materials) {
      results.push({ type: "material", id: m.id, title: m.title, subtitle: m.insight?.contentCategory ?? m.materialType, href: `/professor/materials/${m.id}` });
    }

    const questions = await db.question.findMany({
      where: {
        assessment: { course: { professorId: userId } },
        prompt: { contains: q, mode: "insensitive" },
      },
      select: {
        id: true,
        prompt: true,
        assessment: { select: { id: true, title: true, courseId: true } },
      },
      take: 3,
    });

    for (const qn of questions) {
      if (qn.assessment) {
        results.push({
          type: "question",
          id: qn.id,
          title: qn.prompt.length > 60 ? qn.prompt.slice(0, 60) + "…" : qn.prompt,
          subtitle: qn.assessment.title,
          href: `/professor/courses/${qn.assessment.courseId}/assessments/${qn.assessment.id}`,
        });
      }
    }
  } else if (role === "STUDENT") {
    const enrollments = await db.enrollment.findMany({
      where: { studentId: userId },
      select: { courseId: true, course: { select: { professorId: true } } },
    });
    const courseIds = enrollments.map((e) => e.courseId);
    const professorIds = [...new Set(enrollments.map((e) => e.course.professorId))];

    const [courses, assessments, materials] = await Promise.all([
      db.course.findMany({
        where: {
          enrollments: { some: { studentId: userId } },
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { code: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, title: true, code: true },
        take: 5,
      }),
      db.assessment.findMany({
        where: {
          status: "PUBLISHED",
          course: { enrollments: { some: { studentId: userId } } },
          title: { contains: q, mode: "insensitive" },
        },
        select: { id: true, title: true, course: { select: { code: true } } },
        take: 5,
      }),
      db.material.findMany({
        where: {
          processingStatus: "READY",
          OR: [
            { userId: userId, title: { contains: q, mode: "insensitive" } },
            { userId: userId, materialTopics: { some: { name: { contains: q, mode: "insensitive" } } } },
            { userId: { in: professorIds }, courseId: { in: courseIds }, title: { contains: q, mode: "insensitive" } },
            { userId: { in: professorIds }, courseId: { in: courseIds }, materialTopics: { some: { name: { contains: q, mode: "insensitive" } } } },
          ],
        },
        select: { id: true, title: true, materialType: true, insight: { select: { contentCategory: true } } },
        take: 5,
      }),
    ]);

    for (const c of courses) {
      results.push({ type: "course", id: c.id, title: c.title, subtitle: c.code, href: `/student/courses/${c.id}` });
    }
    for (const a of assessments) {
      results.push({ type: "assessment", id: a.id, title: a.title, subtitle: a.course.code, href: `/student/assessments/${a.id}` });
    }
    for (const m of materials) {
      results.push({ type: "material", id: m.id, title: m.title, subtitle: m.insight?.contentCategory ?? m.materialType, href: `/student/materials/${m.id}` });
    }
  }

  return NextResponse.json({ results });
}
