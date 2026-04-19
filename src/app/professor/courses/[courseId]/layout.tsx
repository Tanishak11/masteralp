import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { redirect, notFound } from "next/navigation";
import { CourseSubNav } from "@/components/features/courses/course-sub-nav";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";

export default async function CourseLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true, title: true, code: true, term: true },
  });

  if (!course) notFound();

  return (
    <div>
      <div className="mb-6">
        <Breadcrumbs
          items={[
            { label: "Courses", href: "/professor/courses" },
            { label: course.code },
          ]}
        />
        <h1 className="text-2xl font-semibold tracking-tight">{course.title}</h1>
        <p className="text-muted-foreground text-sm mt-0.5">{course.term}</p>
      </div>
      <CourseSubNav courseId={course.id} syllabusEnabled={env.SYLLABUS_FEATURE === "on"} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
