import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Library } from "lucide-react";

function truncatePrompt(text: string, max = 100) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max)}…`;
}

function labelEnum(value: string) {
  return value
    .split("_")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
}

export default async function QuestionBankPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const questions = await db.question.findMany({
    where: {
      assessment: { course: { professorId: session.user.id } },
    },
    include: {
      assessment: {
        select: {
          id: true,
          title: true,
          course: { select: { id: true, title: true, code: true } },
        },
      },
      topics: { include: { topic: true } },
      concepts: { include: { concept: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
  });

  const byCourse = new Map<
    string,
    {
      course: { id: string; title: string; code: string };
      questions: typeof questions;
    }
  >();

  for (const q of questions) {
    if (!q.assessment) continue;
    const c = q.assessment.course;
    const bucket = byCourse.get(c.id);
    if (!bucket) {
      byCourse.set(c.id, { course: c, questions: [q] });
    } else {
      bucket.questions.push(q);
    }
  }

  const courseBlocks = Array.from(byCourse.values()).sort((a, b) =>
    a.course.code.localeCompare(b.course.code)
  );

  return (
    <>
      <PageHeader
        title="Question Bank"
        description="Every question from your assessments, organized by course."
      />

      {courseBlocks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <Library className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No questions yet</h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              Add assessments and questions inside a course to populate this
              view. Topics and concepts appear as tags.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {courseBlocks.map(({ course, questions: qs }) => (
            <Card key={course.id} className="overflow-hidden border-border/80 shadow-sm">
              <CardHeader className="border-b border-border/60 bg-muted/30">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-base font-semibold">
                      {course.code}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">{course.title}</p>
                  </div>
                  <Link
                    href={`/professor/courses/${course.id}/assessments`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    View assessments
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 p-0">
                {qs.map((q) => {
                  const tagNames = [
                    ...q.topics.map((t) => t.topic.name),
                    ...q.concepts.map((c) => c.concept.name),
                  ];
                  const uniqueTags = [...new Set(tagNames)];
                  return (
                    <div
                      key={q.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-sm leading-relaxed text-foreground">
                          {truncatePrompt(q.prompt)}
                        </p>
                        {q.assessment && (
                          <p className="text-xs text-muted-foreground">
                            From:{" "}
                            <Link
                              href={`/professor/courses/${course.id}/assessments/${q.assessment.id}`}
                              className="font-medium text-foreground hover:underline"
                            >
                              {q.assessment.title}
                            </Link>
                          </p>
                        )}
                        {uniqueTags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {uniqueTags.map((tag) => (
                              <Badge
                                key={tag}
                                variant="secondary"
                                className="text-xs font-normal"
                              >
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-end">
                        <Badge variant="outline" className="text-xs capitalize">
                          {labelEnum(q.type)}
                        </Badge>
                        <Badge variant="secondary" className="text-xs capitalize">
                          {labelEnum(q.difficulty)}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
