import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

interface Props {
  params: Promise<{ courseId: string }>;
}

export default async function StudentCourseDetailPage({ params }: Props) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId, studentId: session.user.id },
    },
    include: {
      course: {
        select: { title: true, code: true, term: true },
      },
    },
  });

  if (!enrollment) notFound();

  return (
    <>
      <PageHeader
        title={enrollment.course.title}
        description={`${enrollment.course.code} · ${enrollment.course.term}`}
      />

      <Card className="border-zinc-200/80 shadow-sm">
        <CardContent className="flex flex-col gap-4 py-10 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-sm text-muted-foreground">
            A full course hub (modules, grades, and roster context) will live
            here. For now, open your assessments from the Assessments page or
            return to your course list.
          </p>
          <Button variant="outline" asChild>
            <Link href="/student/courses">
              <ArrowLeft className="h-4 w-4" />
              All courses
            </Link>
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
