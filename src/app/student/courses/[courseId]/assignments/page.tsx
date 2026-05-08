import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { listAssignmentsForStudent } from "@/lib/services/assignments";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClipboardList, ArrowLeft, ArrowRight, Users } from "lucide-react";

export default async function StudentAssignmentsListPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { courseId } = await params;

  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    include: { course: { select: { title: true, code: true } } },
  });
  if (!enrollment || enrollment.status !== "APPROVED") notFound();

  const assignments = await listAssignmentsForStudent(courseId, session.user.id);

  return (
    <div className="space-y-6">
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="-ml-2 h-7 text-muted-foreground"
      >
        <Link href={`/student/courses/${courseId}`}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {enrollment.course.code ?? "course"}
        </Link>
      </Button>
      <PageHeader
        title="Assignments"
        description="Read the brief, join your group, and submit your work."
      />

      {assignments.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <ClipboardList className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
            <p className="text-sm">
              No published assignments yet. Check back soon.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {assignments.map((a) => (
            <Card key={a.id} className="transition-shadow hover:shadow-md">
              <CardContent className="py-4">
                <Link
                  href={`/student/courses/${courseId}/assignments/${a.id}`}
                  className="block"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-semibold">{a.title}</h3>
                      {a.preview && (
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                          {a.preview}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="secondary" className="capitalize">
                          {a.mode.toLowerCase()}
                        </Badge>
                        {a.dueAt && (
                          <span>
                            Due {new Date(a.dueAt).toLocaleDateString()}
                          </span>
                        )}
                        {a.mode === "GROUP" && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" />
                            Group assignment
                          </span>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </div>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
