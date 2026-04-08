"use client";

import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CheckCircle2,
  Link2,
  Link2Off,
  AlertTriangle,
  BookOpen,
  ClipboardList,
  HelpCircle,
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";

type LinkSource = "EXACT" | "FUZZY" | "AI_INFERRED" | "MANUAL" | "UNLINKED";

interface TopicEntry {
  id: string;
  name: string;
  description: string | null;
  importance: string;
  isInferred: boolean;
  courseTopicId: string | null;
  linkSource: LinkSource;
  linkConfidence: number | null;
}

interface ConceptEntry {
  id: string;
  name: string;
  definition: string | null;
  category: string | null;
  isInferred: boolean;
  courseConceptId: string | null;
  linkSource: LinkSource;
  linkConfidence: number | null;
}

interface UsageSummary {
  material: { id: string; title: string };
  assessmentCount: number;
  studyPlanCount: number;
  questionCount: number;
  recentAssessments: Array<{ id: string; title: string; createdAt: string }>;
  topicLinkCounts: { exact: number; fuzzy: number; manual: number; unlinked: number };
  conceptLinkCounts: { exact: number; fuzzy: number; manual: number; unlinked: number };
}

interface CourseTopic {
  id: string;
  name: string;
}

interface CourseConcept {
  id: string;
  name: string;
}

interface Props {
  materialId: string;
  courseId: string | null;
  topics: TopicEntry[];
  concepts: ConceptEntry[];
}

export function KnowledgeGraphPanel({
  materialId,
  courseId,
  topics,
  concepts,
}: Props) {
  const queryClient = useQueryClient();

  // Usage summary
  const { data: usage, isLoading: usageLoading } = useQuery<UsageSummary>({
    queryKey: ["material-usage", materialId],
    queryFn: async () => {
      const r = await fetch(`/api/materials/${materialId}/usage`);
      if (!r.ok) throw new Error("Failed to load usage");
      return r.json();
    },
  });

  // Course topics + concepts (for the manual link picker)
  const { data: courseTopics = [] } = useQuery<CourseTopic[]>({
    queryKey: ["course-topics", courseId],
    queryFn: async () => {
      if (!courseId) return [];
      const r = await fetch(`/api/courses/${courseId}/taxonomy`);
      if (!r.ok) return [];
      const data = await r.json();
      return Array.isArray(data?.topics) ? data.topics : [];
    },
    enabled: !!courseId,
  });

  const { data: courseConcepts = [] } = useQuery<CourseConcept[]>({
    queryKey: ["course-concepts", courseId],
    queryFn: async () => {
      if (!courseId) return [];
      const r = await fetch(`/api/courses/${courseId}/taxonomy`);
      if (!r.ok) return [];
      const data = await r.json();
      return Array.isArray(data?.concepts) ? data.concepts : [];
    },
    enabled: !!courseId,
  });

  const linkMutation = useMutation({
    mutationFn: async (vars: {
      kind: "topic" | "concept";
      entryId: string;
      targetId: string;
    }) => {
      const r = await fetch(`/api/materials/${materialId}/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vars),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error || "Failed to link");
      }
      return r.json();
    },
    onSuccess: () => {
      toast.success("Linked successfully");
      queryClient.invalidateQueries({ queryKey: ["professor-material", materialId] });
      queryClient.invalidateQueries({ queryKey: ["material-usage", materialId] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  if (!courseId) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <Link2Off className="h-8 w-8 mx-auto mb-3 text-muted-foreground/40" />
          <p className="text-sm font-medium">Not assigned to a course yet</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
            Assign this material to a course above to enable knowledge graph
            linkage and see how it powers assessments and study plans.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Usage summary — what this material powers */}
      <Card>
        <CardHeader>
          <CardTitle className="font-semibold flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
              <Link2 className="h-4 w-4 text-primary" />
            </div>
            Used in
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Assessments and study plans built from this material
          </p>
        </CardHeader>
        <CardContent>
          {usageLoading ? (
            <div className="grid grid-cols-3 gap-3">
              <Skeleton className="h-20 rounded-lg" />
              <Skeleton className="h-20 rounded-lg" />
              <Skeleton className="h-20 rounded-lg" />
            </div>
          ) : usage ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <UsageStat
                  icon={ClipboardList}
                  label="Assessments"
                  value={usage.assessmentCount}
                />
                <UsageStat icon={BookOpen} label="Study plans" value={usage.studyPlanCount} />
                <UsageStat icon={HelpCircle} label="Questions" value={usage.questionCount} />
              </div>
              {usage.recentAssessments.length > 0 && (
                <ul className="mt-4 divide-y divide-border">
                  {usage.recentAssessments.map((a) => (
                    <li key={a.id} className="flex items-center justify-between py-2.5">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{a.title}</p>
                        <p className="text-xs text-muted-foreground">
                          Created {new Date(a.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/professor/assessments`}>
                          View
                        </Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {usage.assessmentCount === 0 && usage.studyPlanCount === 0 && (
                <p className="text-xs text-muted-foreground mt-3">
                  This material hasn&rsquo;t been used to generate any content yet.
                  Assign it to questions or generate a study plan that uses it.
                </p>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Linkage breakdown */}
      {usage && (
        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">Knowledge linkage</CardTitle>
            <p className="text-xs text-muted-foreground">
              How extracted topics and concepts map to your course curriculum
            </p>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <LinkageBreakdown label="Topics" counts={usage.topicLinkCounts} />
              <LinkageBreakdown label="Concepts" counts={usage.conceptLinkCounts} />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Topic linkage detail */}
      {topics.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">
              Topic linkage ({topics.length})
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Click any unlinked topic to manually map it to a course topic.
            </p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {topics.map((t) => (
                <li key={t.id} className="py-3">
                  <div className="flex items-start gap-3">
                    <LinkSourceIcon source={t.linkSource} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium">{t.name}</p>
                        <LinkSourceBadge
                          source={t.linkSource}
                          confidence={t.linkConfidence}
                        />
                      </div>
                      {t.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                          {t.description}
                        </p>
                      )}
                    </div>
                    {t.linkSource === "UNLINKED" && courseTopics.length > 0 && (
                      <Select
                        onValueChange={(targetId) => {
                          if (typeof targetId !== "string") return;
                          linkMutation.mutate({
                            kind: "topic",
                            entryId: t.id,
                            targetId,
                          });
                        }}
                      >
                        <SelectTrigger className="w-48 h-8 text-xs">
                          <SelectValue placeholder="Link to topic..." />
                        </SelectTrigger>
                        <SelectContent>
                          {courseTopics.map((ct) => (
                            <SelectItem key={ct.id} value={ct.id}>
                              {ct.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Concept linkage detail */}
      {concepts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">
              Concept linkage ({concepts.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {concepts.map((c) => (
                <li key={c.id} className="py-3">
                  <div className="flex items-start gap-3">
                    <LinkSourceIcon source={c.linkSource} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium">{c.name}</p>
                        <LinkSourceBadge
                          source={c.linkSource}
                          confidence={c.linkConfidence}
                        />
                      </div>
                      {c.definition && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                          {c.definition}
                        </p>
                      )}
                    </div>
                    {c.linkSource === "UNLINKED" && courseConcepts.length > 0 && (
                      <Select
                        onValueChange={(targetId) => {
                          if (typeof targetId !== "string") return;
                          linkMutation.mutate({
                            kind: "concept",
                            entryId: c.id,
                            targetId,
                          });
                        }}
                      >
                        <SelectTrigger className="w-48 h-8 text-xs">
                          <SelectValue placeholder="Link to concept..." />
                        </SelectTrigger>
                        <SelectContent>
                          {courseConcepts.map((cc) => (
                            <SelectItem key={cc.id} value={cc.id}>
                              {cc.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function UsageStat({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof ClipboardList;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center gap-2 mb-1">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function LinkageBreakdown({
  label,
  counts,
}: {
  label: string;
  counts: { exact: number; fuzzy: number; manual: number; unlinked: number };
}) {
  const total = counts.exact + counts.fuzzy + counts.manual + counts.unlinked;
  if (total === 0) {
    return (
      <div>
        <p className="text-xs text-muted-foreground mb-2">{label}</p>
        <p className="text-sm text-muted-foreground">No {label.toLowerCase()} extracted yet.</p>
      </div>
    );
  }
  const linkedTotal = counts.exact + counts.fuzzy + counts.manual;
  const pct = Math.round((linkedTotal / total) * 100);

  return (
    <div>
      <div className="flex items-baseline justify-between mb-2">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xs font-medium tabular-nums">
          {linkedTotal}/{total} linked ({pct}%)
        </p>
      </div>
      <div className="h-2 rounded-full overflow-hidden bg-muted flex">
        {counts.exact > 0 && (
          <div
            className="bg-success"
            style={{ width: `${(counts.exact / total) * 100}%` }}
            title={`Exact: ${counts.exact}`}
          />
        )}
        {counts.manual > 0 && (
          <div
            className="bg-primary"
            style={{ width: `${(counts.manual / total) * 100}%` }}
            title={`Manual: ${counts.manual}`}
          />
        )}
        {counts.fuzzy > 0 && (
          <div
            className="bg-warning"
            style={{ width: `${(counts.fuzzy / total) * 100}%` }}
            title={`Fuzzy: ${counts.fuzzy}`}
          />
        )}
        {counts.unlinked > 0 && (
          <div
            className="bg-destructive/40"
            style={{ width: `${(counts.unlinked / total) * 100}%` }}
            title={`Unlinked: ${counts.unlinked}`}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-3 mt-2 text-[11px]">
        {counts.exact > 0 && (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-success" /> Exact ({counts.exact})
          </span>
        )}
        {counts.manual > 0 && (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-primary" /> Manual ({counts.manual})
          </span>
        )}
        {counts.fuzzy > 0 && (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-warning" /> Fuzzy ({counts.fuzzy})
          </span>
        )}
        {counts.unlinked > 0 && (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-destructive/40" /> Unlinked ({counts.unlinked})
          </span>
        )}
      </div>
    </div>
  );
}

function LinkSourceIcon({ source }: { source: LinkSource }) {
  if (source === "EXACT" || source === "MANUAL") {
    return <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />;
  }
  if (source === "FUZZY" || source === "AI_INFERRED") {
    return <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />;
  }
  return <Link2Off className="h-4 w-4 text-destructive shrink-0 mt-0.5" />;
}

function LinkSourceBadge({
  source,
  confidence,
}: {
  source: LinkSource;
  confidence: number | null;
}) {
  if (source === "EXACT") {
    return (
      <Badge variant="secondary" className="text-[10px] bg-success/10 text-success">
        Exact match
      </Badge>
    );
  }
  if (source === "MANUAL") {
    return (
      <Badge variant="secondary" className="text-[10px] bg-primary/10 text-primary">
        Manually linked
      </Badge>
    );
  }
  if (source === "FUZZY") {
    return (
      <Badge variant="secondary" className="text-[10px] bg-warning/10 text-warning">
        Fuzzy {confidence !== null && `${Math.round(confidence * 100)}%`}
      </Badge>
    );
  }
  if (source === "AI_INFERRED") {
    return (
      <Badge variant="secondary" className="text-[10px] bg-info/10 text-info">
        AI inferred
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-[10px] bg-destructive/10 text-destructive">
      Unlinked
    </Badge>
  );
}
