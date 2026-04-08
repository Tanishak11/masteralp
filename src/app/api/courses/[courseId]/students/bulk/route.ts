import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  notFound,
} from "@/lib/api-utils";
import { bulkEnrollSchema } from "@/lib/validations";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });

  if (!course) return notFound("Course not found");

  const parsed = await parseBody(req, bulkEnrollSchema);
  if (parsed instanceof NextResponse) return parsed;

  const normalizedEmails = parsed.emails
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));

  const users = await db.user.findMany({
    where: { email: { in: normalizedEmails }, role: "STUDENT" },
    select: { id: true, email: true },
  });

  const existingEnrollments = await db.enrollment.findMany({
    where: { courseId, studentId: { in: users.map((u) => u.id) } },
    select: { studentId: true },
  });
  const alreadyEnrolled = new Set(
    existingEnrollments.map((e) => e.studentId)
  );

  const toEnroll = users.filter((u) => !alreadyEnrolled.has(u.id));

  if (toEnroll.length > 0) {
    await db.enrollment.createMany({
      data: toEnroll.map((u) => ({ courseId, studentId: u.id })),
    });
  }

  const foundEmails = new Set(users.map((u) => u.email));
  const notFoundEmails = normalizedEmails.filter((e) => !foundEmails.has(e));

  return NextResponse.json({
    enrolled: toEnroll.length,
    alreadyEnrolled: alreadyEnrolled.size,
    notFound: notFoundEmails,
    total: normalizedEmails.length,
  });
}
