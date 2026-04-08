import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Library } from "lucide-react";
import { QuestionBankFilters } from "@/components/features/questions/question-bank-filters";
import type { Prisma, DifficultyLevel } from "@/generated/prisma/client";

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

export default async function QuestionBankPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const difficultyFilter = typeof sp.difficulty === "string" ? sp.difficulty : "";
  const courseFilter = typeof sp.course === "string" ? sp.course : "";

  const courses = await db.course.findMany({
    where: { professorId: session.user.id },
    select: { id: true, title: true, code: true },
    orderBy: { code: "asc" },
  });
  const courseIds = courseFilter
    ? courses.filter((c) => c.id === courseFilter).map((c) => c.id)
    : courses.map((c) => c.id);

  const where: Prisma.QuestionWhereInput = {
    assessment: { courseId: { in: courseIds } },
    ...(q.length >= 2 && {
      prompt: { contains: q, mode: "insensitive" },
    }),
    ...(difficultyFilter && difficultyFilter !== "all" && {
      difficulty: difficultyFilter as DifficultyLevel,
    }),
  };

  const [questions, totalCount] = await Promise.all([
    db.question.findMany({
      where,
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
      take: 100,
    }),
    db.question.count({ where }),
  ]);

  const byCourse = new Map<
    string,
    {
      course: { id: string; title: string; code: string };
      questions: typeof questions;
    }
  >();

  for (const question of questions) {
    if (!question.assessment) continue;
    const c = question.assessment.course;
    const bucket = byCourse.get(c.id);
    if (!bucket) {
      byCourse.set(c.id, { course: c, questions: [question] });
    } else {
      bucket.questions.push(question);
    }
  }

  const courseBlocks = Array.from(byCourse.values()).sort((a, b) =>
    a.course.code.localeCompare(b.course.code)
  );

  return (
    <>
      <PageHeader
        title="Question Bank"
        description={`${totalCount} question${totalCount !== 1 ? "s" : ""} across ${courses.length} course${courses.length !== 1 ? "s" : ""}.`}
      />

      <QuestionBankFilters
        courses={courses.map((c) => ({ id: c.id, code: c.code }))}
      />

      {courseBlocks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <Library className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">
              {q || difficultyFilter ? "No matching questions" : "No questions yet"}
            </h3>
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              {q || difficultyFilter
                ? "Try adjusting your search or filters."
                : "Add assessments and questions inside a course to populate this view."}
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
                  <div className="flex items-center gap-3">
                    <Badge variant="secondary" className="text-xs">
                      {qs.length} question{qs.length !== 1 ? "s" : ""}
                    </Badge>
                    <Link
                      href={`/professor/courses/${course.id}/assessments`}
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      View assessments
                    </Link>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 p-0">
                {qs.map((question) => {
                  const tagNames = [
                    ...question.topics.map((t) => t.topic.name),
                    ...question.concepts.map((c) => c.concept.name),
                  ];
                  const uniqueTags = [...new Set(tagNames)];
                  return (
                    <div
                      key={question.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-sm leading-relaxed text-foreground">
                          {truncatePrompt(question.prompt)}
                        </p>
                        {question.assessment && (
                          <p className="text-xs text-muted-foreground">
                            From:{" "}
                            <Link
                              href={`/professor/courses/${course.id}/assessments/${question.assessment.id}`}
                              className="font-medium text-foreground hover:underline"
                            >
                              {question.assessment.title}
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
                          {labelEnum(question.type)}
                        </Badge>
                        <Badge variant="secondary" className="text-xs capitalize">
                          {labelEnum(question.difficulty)}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))}
          {totalCount > 100 && (
            <p className="text-center text-sm text-muted-foreground">
              Showing 100 of {totalCount} questions. Use search to narrow results.
            </p>
          )}
        </div>
      )}
    </>
  );
}
