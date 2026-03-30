import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface Question {
  id: string;
  type: string;
  prompt: string;
  points: number;
  difficulty: string;
  explanation?: string;
  answerKey?: unknown;
  options?: unknown;
  topics: { topic: { id: string; name: string } }[];
  concepts: { concept: { id: string; name: string } }[];
  chapters: { chapter: { id: string; name: string } }[];
  objectives: {
    learningObjective: { id: string; code: string; description: string };
  }[];
}

const typeLabels: Record<string, string> = {
  MULTIPLE_CHOICE: "Multiple Choice",
  MULTIPLE_SELECT: "Multiple Select",
  TRUE_FALSE: "True / False",
  SHORT_ANSWER: "Short Answer",
  LONG_ANSWER: "Long Answer",
};

const difficultyColors: Record<string, string> = {
  EASY: "bg-green-50 text-green-700 border-green-200",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200",
  HARD: "bg-red-50 text-red-700 border-red-200",
};

export function QuestionCard({
  question,
  index,
}: {
  question: Question;
  index: number;
}) {
  const allTags = [
    ...question.topics.map((t) => t.topic.name),
    ...question.concepts.map((c) => c.concept.name),
    ...question.chapters.map((ch) => ch.chapter.name),
    ...question.objectives.map(
      (o) => o.learningObjective.code || o.learningObjective.description
    ),
  ];

  return (
    <Card>
      <CardContent className="py-4">
        <div className="flex items-start gap-4">
          <div className="h-8 w-8 rounded-lg bg-zinc-100 flex items-center justify-center text-sm font-medium text-zinc-600 shrink-0">
            {index + 1}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="outline" className="text-xs">
                {typeLabels[question.type] || question.type}
              </Badge>
              <Badge
                variant="outline"
                className={difficultyColors[question.difficulty]}
              >
                {question.difficulty.toLowerCase()}
              </Badge>
              <span className="text-xs text-muted-foreground ml-auto">
                {question.points} pts
              </span>
            </div>
            <p className="text-sm mb-2">{question.prompt}</p>

            {Array.isArray(question.options) && (
              <div className="space-y-1 mb-2">
                {(question.options as string[]).map((opt, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 text-sm text-muted-foreground"
                  >
                    <span className="text-xs font-medium w-5">
                      {String.fromCharCode(65 + i)}.
                    </span>
                    {opt}
                  </div>
                ))}
              </div>
            )}

            {allTags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {allTags.map((tag, i) => (
                  <Badge key={i} variant="secondary" className="text-xs">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
