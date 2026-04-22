import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  BookOpen,
  Lightbulb,
  AlertTriangle,
  MessageCircle,
  Target,
  ListChecks,
} from "lucide-react";

// Mirrors the schema the generator prompt asks for. Kept loose (`| undefined`)
// because the DB column is JSON and may predate schema tweaks.
export interface ClassReviewContent {
  overview?: string;
  keyTakeaways?: string[];
  hardestQuestions?: Array<{
    questionPrompt: string;
    classAccuracy: number;
    whyHard: string;
    walkthrough: string;
    commonWrongPatterns?: string[];
  }>;
  misconceptions?: Array<{
    concept: string;
    whatStudentsThink: string;
    whatsActuallyTrue: string;
    exampleFix?: string;
  }>;
  conceptRecap?: Array<{ concept: string; summary: string }>;
  discussionPrompts?: string[];
}

export function ClassReviewView({ content }: { content: ClassReviewContent }) {
  return (
    <div className="space-y-6 class-review-root">
      {content.overview && (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <BookOpen className="h-4 w-4" />
              Overview
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed">{content.overview}</p>
          </CardContent>
        </Card>
      )}

      {content.keyTakeaways && content.keyTakeaways.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <ListChecks className="h-4 w-4" />
              Key takeaways
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {content.keyTakeaways.map((t, i) => (
                <li key={i} className="flex gap-2 text-sm">
                  <span className="text-muted-foreground tabular-nums">
                    {i + 1}.
                  </span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {content.hardestQuestions && content.hardestQuestions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <Target className="h-4 w-4" />
              Hardest questions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-5">
              {content.hardestQuestions.map((q, i) => (
                <div key={i} className="space-y-2 border-b pb-5 last:border-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium">
                      Q{i + 1}. {q.questionPrompt}
                    </p>
                    <div className="shrink-0 text-right">
                      <p className="text-xs text-muted-foreground">Class accuracy</p>
                      <p className="text-sm font-semibold tabular-nums">
                        {Math.round(q.classAccuracy)}%
                      </p>
                    </div>
                  </div>
                  <Progress value={Math.round(q.classAccuracy)} className="h-1.5" />
                  <div className="grid gap-2 text-sm leading-relaxed">
                    <p>
                      <span className="text-xs uppercase tracking-wide text-muted-foreground">
                        Why it was hard
                      </span>
                      <br />
                      {q.whyHard}
                    </p>
                    <p>
                      <span className="text-xs uppercase tracking-wide text-muted-foreground">
                        Walkthrough
                      </span>
                      <br />
                      {q.walkthrough}
                    </p>
                    {q.commonWrongPatterns && q.commonWrongPatterns.length > 0 && (
                      <div>
                        <span className="text-xs uppercase tracking-wide text-muted-foreground">
                          Common wrong patterns
                        </span>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {q.commonWrongPatterns.map((p, j) => (
                            <Badge key={j} variant="outline" className="text-xs">
                              {p}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {content.misconceptions && content.misconceptions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              Misconceptions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {content.misconceptions.map((m, i) => (
                <div key={i} className="rounded-lg border p-3">
                  <p className="text-sm font-medium">{m.concept}</p>
                  <div className="mt-2 grid gap-2 text-sm leading-relaxed">
                    <p>
                      <span className="text-xs uppercase tracking-wide text-destructive">
                        What students think
                      </span>
                      <br />
                      {m.whatStudentsThink}
                    </p>
                    <p>
                      <span className="text-xs uppercase tracking-wide text-success">
                        What&apos;s actually true
                      </span>
                      <br />
                      {m.whatsActuallyTrue}
                    </p>
                    {m.exampleFix && (
                      <p>
                        <span className="text-xs uppercase tracking-wide text-muted-foreground">
                          Example fix
                        </span>
                        <br />
                        {m.exampleFix}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {content.conceptRecap && content.conceptRecap.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <Lightbulb className="h-4 w-4" />
              Concept recap
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {content.conceptRecap.map((c, i) => (
                <div key={i} className="border-b pb-3 last:border-0 last:pb-0">
                  <p className="text-sm font-medium">{c.concept}</p>
                  <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                    {c.summary}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {content.discussionPrompts && content.discussionPrompts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium flex items-center gap-2">
              <MessageCircle className="h-4 w-4" />
              Discussion prompts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {content.discussionPrompts.map((p, i) => (
                <li key={i} className="flex gap-2 text-sm">
                  <span className="text-muted-foreground tabular-nums">
                    {i + 1}.
                  </span>
                  <span>{p}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
