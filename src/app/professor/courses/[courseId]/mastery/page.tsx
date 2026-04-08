import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getClassMasteryHeatmap } from "@/lib/services/mastery";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MasteryHeatmap } from "@/components/features/mastery/mastery-heatmap";
import { db } from "@/lib/db";

export default async function CourseMasteryPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId, professorId: session.user.id },
    select: { title: true, code: true },
  });

  if (!course) redirect("/professor/courses");

  const { students, concepts } = await getClassMasteryHeatmap(courseId);

  const misconceptionStudents = students.filter((s) =>
    s.mastery.some((m) => m.hasMisconceptions)
  );

  const avgMastery =
    students.length > 0
      ? Math.round(
          students.reduce((sum, s) => {
            const studentAvg =
              s.mastery.length > 0
                ? s.mastery.reduce((acc, m) => acc + m.score, 0) / s.mastery.length
                : 0;
            return sum + studentAvg;
          }, 0) / students.length
        )
      : 0;

  return (
    <>
      <PageHeader
        title="Mastery Heatmap"
        description={`${course.code} \u00B7 ${course.title} \u2014 Concept-level mastery for all students`}
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Students</p>
            <p className="mt-1 text-2xl font-semibold">{students.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Avg. Mastery</p>
            <p className="mt-1 text-2xl font-semibold">{avgMastery}%</p>
          </CardContent>
        </Card>
        <Card className={misconceptionStudents.length > 0 ? "border-red-200/60" : ""}>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">With Misconceptions</p>
            <p
              className={`mt-1 text-2xl font-semibold ${
                misconceptionStudents.length > 0 ? "text-red-600" : ""
              }`}
            >
              {misconceptionStudents.length}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">
            Student &times; Concept Mastery
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Hover over cells for details. Red = misconception, amber = beginning, yellow =
            developing, blue = proficient, green = mastered.
          </p>
        </CardHeader>
        <CardContent>
          <MasteryHeatmap students={students} concepts={concepts} />
        </CardContent>
      </Card>
    </>
  );
}
