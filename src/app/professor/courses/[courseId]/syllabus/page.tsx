import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { redirect, notFound } from "next/navigation";
import { SyllabusTab } from "@/components/features/syllabus/syllabus-tab";

export default async function SyllabusPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  if (env.SYLLABUS_FEATURE !== "on") notFound();

  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;
  const course = await db.course.findFirst({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true, title: true, code: true },
  });
  if (!course) notFound();

  return <SyllabusTab courseId={course.id} courseCode={course.code} courseTitle={course.title} />;
}
