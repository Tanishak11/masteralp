import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { CourseSubNav } from "@/components/features/courses/course-sub-nav";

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
        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
          <a href="/professor/courses" className="hover:text-foreground transition-colors">
            Courses
          </a>
          <span>/</span>
          <span className="text-foreground">{course.code}</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{course.title}</h1>
        <p className="text-muted-foreground text-sm mt-0.5">{course.term}</p>
      </div>
      <CourseSubNav courseId={course.id} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
