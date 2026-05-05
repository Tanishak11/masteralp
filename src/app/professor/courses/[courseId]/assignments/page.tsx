import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { listAssignmentsForProfessor } from "@/lib/services/assignments";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ClipboardList, Plus, Users, EyeOff, Lock } from "lucide-react";

export default async function AssignmentsListPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true },
  });
  if (!course) notFound();

  const assignments = await listAssignmentsForProfessor(courseId, session.user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignments"
        description="Create assignments, manage groups, and review submissions."
      >
        <Button asChild>
          <Link href={`/professor/courses/${courseId}/assignments/new`}>
            <Plus className="h-4 w-4" />
            New assignment
          </Link>
        </Button>
      </PageHeader>

      {assignments.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <ClipboardList className="h-5 w-5 text-muted-foreground" />
            </div>
            <h3 className="text-base font-medium">No assignments yet</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create your first assignment so teams can submit their work.
            </p>
            <Button asChild className="mt-5">
              <Link href={`/professor/courses/${courseId}/assignments/new`}>
                <Plus className="h-4 w-4" />
                Create assignment
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {assignments.map((a) => (
            <Card key={a.id} className="transition-shadow hover:shadow-md">
              <CardContent className="py-4">
                <Link
                  href={`/professor/courses/${courseId}/assignments/${a.id}`}
                  className="block"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-semibold truncate">
                          {a.title}
                        </h3>
                        {a.status === "DRAFT" ? (
                          <Badge
                            variant="outline"
                            className="gap-1 border-warning/60 text-warning"
                          >
                            <EyeOff className="h-3 w-3" />
                            Draft — hidden
                          </Badge>
                        ) : (
                          <Badge>Published</Badge>
                        )}
                        {a.submissionsLocked && (
                          <Badge variant="outline" className="gap-1">
                            <Lock className="h-3 w-3" />
                            Locked
                          </Badge>
                        )}
                      </div>
                      {a.preview && (
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                          {a.preview}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="capitalize">{a.mode.toLowerCase()}</span>
                        {a.dueAt && (
                          <span>
                            Due {new Date(a.dueAt).toLocaleDateString()}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {a.groupCount} groups · {a.submissionCount} submissions
                        </span>
                      </div>
                    </div>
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
