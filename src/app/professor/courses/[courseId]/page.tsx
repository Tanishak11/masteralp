import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users, ClipboardList, BookOpen, Target } from "lucide-react";

export default async function CourseOverviewPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      _count: {
        select: {
          enrollments: true,
          assessments: true,
          topics: true,
          learningObjectives: true,
        },
      },
    },
  });

  if (!course) redirect("/professor/courses");

  const stats = [
    { label: "Students", value: course._count.enrollments, icon: Users },
    { label: "Assessments", value: course._count.assessments, icon: ClipboardList },
    { label: "Topics", value: course._count.topics, icon: BookOpen },
    { label: "Objectives", value: course._count.learningObjectives, icon: Target },
  ];

  const recentAssessments = await db.assessment.findMany({
    where: { courseId },
    orderBy: { createdAt: "desc" },
    take: 5,
    include: {
      _count: { select: { attempts: true, questions: true } },
    },
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-semibold mt-1">{stat.value}</p>
                </div>
                <stat.icon className="h-5 w-5 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {course.description && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium">About</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{course.description}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Recent Assessments</CardTitle>
        </CardHeader>
        <CardContent>
          {recentAssessments.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No assessments created yet.
            </p>
          ) : (
            <div className="space-y-3">
              {recentAssessments.map((assessment) => (
                <div
                  key={assessment.id}
                  className="flex items-center justify-between py-2 border-b last:border-0"
                >
                  <div>
                    <p className="text-sm font-medium">{assessment.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {assessment._count.questions} questions · {assessment._count.attempts} attempts
                    </p>
                  </div>
                  <Badge
                    variant={
                      assessment.status === "PUBLISHED"
                        ? "default"
                        : assessment.status === "DRAFT"
                        ? "secondary"
                        : "outline"
                    }
                  >
                    {assessment.status.toLowerCase()}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
