"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Loader2,
  BookOpen,
  Hash,
  Layers,
  Sparkles,
  RefreshCcw,
  AlertCircle,
  CheckCircle2,
  Users,
  Brain,
  Target,
  Lightbulb,
  GraduationCap,
  AlertTriangle,
  Beaker,
  Tag,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { KnowledgeGraphPanel } from "@/components/features/materials/knowledge-graph-panel";

interface Chunk {
  id: string;
  chunkIndex: number;
  text: string;
  tokenCount: number;
  pageNumber: number | null;
  sectionTitle: string | null;
}

interface ProcessingJob {
  id: string;
  status: string;
  parserUsed: string | null;
  chunksCreated: number | null;
  totalTokens: number | null;
  extractionTime: number | null;
  errorMessage: string | null;
  createdAt: string;
}

interface GeneratedUsage {
  generatedContent: {
    id: string;
    type: string;
    title: string;
    createdAt: string;
  };
}

interface MaterialInsight {
  shortSummary: string;
  detailedSummary: string;
  keyTakeaways: string[];
  topicsJson: TopicEntry[];
  conceptsJson: ConceptEntry[];
  factsAndFormulas: string[];
  likelyTestablePoints: string[];
  studyPriority: string;
  difficultyLevel: string;
  confidenceScore: number;
  completenessScore: number;
  completenessWarnings: string[];
  modelUsed: string;
  version: number;
  generatedAt: string;
  // Optional fields extracted by the v3 analyzer. May be missing on
  // materials analyzed before the upgrade.
  recommendedUses?: string[];
  learningObjectives?: string[];
  prerequisiteTopics?: string[];
  assessmentRelevance?: {
    examLikelihood?: string;
    questionTypes?: string[];
    testableDepth?: string;
  };
  estimatedStudyMins?: number;
  keyQuestions?: string[];
}

interface ChunkAnchor {
  id: string;
  section: string | null;
  page: number | null;
  idx: number;
}

interface TopicEntry {
  id: string;
  name: string;
  description: string | null;
  parentTopic: string | null;
  importance: string;
  isInferred: boolean;
  // Either the new structured anchor array OR the legacy string[]. The
  // UI handles both for backwards compatibility with materials analyzed
  // before the v3 upgrade.
  sourceChunks: ChunkAnchor[] | string[] | null;
  sortOrder: number;
  courseTopicId: string | null;
  linkSource: "EXACT" | "FUZZY" | "AI_INFERRED" | "MANUAL" | "UNLINKED";
  linkConfidence: number | null;
}

interface ConceptEntry {
  id: string;
  name: string;
  definition: string | null;
  category: string | null;
  relatedTopics: string[];
  isInferred: boolean;
  sourceChunks: ChunkAnchor[] | null;
  courseConceptId: string | null;
  linkSource: "EXACT" | "FUZZY" | "AI_INFERRED" | "MANUAL" | "UNLINKED";
  linkConfidence: number | null;
}

interface MaterialDetail {
  id: string;
  title: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  processingStatus: string;
  analysisStatus: string;
  analysisVersion: number;
  extractedText: string | null;
  wordCount: number | null;
  pageCount: number | null;
  courseId: string | null;
  parsingMetadata: Record<string, unknown> | null;
  tags: string[] | null;
  createdAt: string;
  updatedAt: string;
  folder: { id: string; name: string; color?: string | null } | null;
  chunks: Chunk[];
  processingJobs: ProcessingJob[];
  generatedContents: GeneratedUsage[];
  insight: MaterialInsight | null;
  materialTopics: TopicEntry[];
  materialConcepts: ConceptEntry[];
  _count: { chunks: number; generatedContents: number; materialTopics: number; materialConcepts: number };
}

type Course = { id: string; title: string; code: string };

export default function ProfessorMaterialDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [userSelectedTab, setUserSelectedTab] = useState<string | null>(null);

  const { data: courses = [] } = useQuery({
    queryKey: ["professor-courses"],
    queryFn: async () => {
      const r = await fetch("/api/professor/courses");
      if (!r.ok) return [];
      const data = await r.json();
      return (Array.isArray(data) ? data : []) as Course[];
    },
  });

  const { data: material = null, isLoading: loading } = useQuery({
    queryKey: ["professor-material", params.materialId],
    queryFn: async () => {
      const res = await fetch(`/api/materials/${params.materialId}`);
      if (!res.ok) {
        toast.error("Material not found");
        router.push("/professor/materials");
        return null;
      }
      return res.json() as Promise<MaterialDetail>;
    },
    retry: false,
    refetchInterval: (query) => {
      const d = query.state.data;
      if (
        d &&
        (d.processingStatus === "PENDING" ||
          d.processingStatus === "PROCESSING" ||
          d.analysisStatus === "ANALYZING")
      ) {
        return 3000;
      }
      return false;
    },
  });


  const invalidateMaterial = () =>
    queryClient.invalidateQueries({ queryKey: ["professor-material", params.materialId] });

  const handleReprocess = async () => {
    const res = await fetch(`/api/materials/${params.materialId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reprocess" }),
    });
    if (res.ok) {
      toast.success("Reprocessing started");
      invalidateMaterial();
    }
  };

  const handleReanalyze = async () => {
    const res = await fetch(`/api/materials/${params.materialId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reanalyze" }),
    });
    if (res.ok) {
      toast.success("AI analysis started");
      invalidateMaterial();
    }
  };

  const handleAssignCourse = async (courseId: string | null) => {
    const res = await fetch(`/api/materials/${params.materialId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courseId }),
    });
    if (res.ok) {
      toast.success(courseId ? "Assigned to course" : "Unassigned from course");
      invalidateMaterial();
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!material) return null;

  const isReady = material.processingStatus === "READY";
  const isFailed = material.processingStatus === "FAILED";
  const isProcessing = material.processingStatus === "PROCESSING" || material.processingStatus === "PENDING";
  const isAnalyzing = material.analysisStatus === "ANALYZING";
  const isAnalyzed = material.analysisStatus === "COMPLETED" && material.insight !== null;
  const analysisFailed = material.analysisStatus === "FAILED";
  const job = material.processingJobs[0];
  const assignedCourse = courses.find((c) => c.id === material.courseId);
  const insight = material.insight;
  const defaultTab = isAnalyzed ? "intelligence" : "content";
  const activeTab = userSelectedTab ?? defaultTab;

  return (
    <>
      <div className="mb-4">
        <Link
          href="/professor/materials"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Materials
        </Link>
      </div>

      <PageHeader title={material.title} description={material.originalFileName}>
        {isReady && (
          <Button variant="outline" size="sm" onClick={handleReanalyze}>
            <Brain className="mr-2 h-4 w-4" />
            {isAnalyzed ? "Re-analyze" : "Analyze with AI"}
          </Button>
        )}
        {(isFailed || isReady) && (
          <Button variant="outline" size="sm" onClick={handleReprocess}>
            <RefreshCcw className="mr-2 h-4 w-4" />
            Reprocess
          </Button>
        )}
      </PageHeader>

      {/* Course assignment */}
      <Card className="mb-6">
        <CardContent className="flex items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-info/10 dark:bg-blue-950/30 shrink-0">
            <Users className="h-5 w-5 text-info" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">Course Assignment</p>
            <p className="text-xs text-muted-foreground">
              {assignedCourse
                ? `Available to students in ${assignedCourse.code}`
                : "Not assigned to any course yet. Assign to make it available to students."}
            </p>
          </div>
          <Select
            value={material.courseId ?? "none"}
            onValueChange={(v) => handleAssignCourse(v === "none" ? null : v)}
          >
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Select course" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No course</SelectItem>
              {courses.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.code} - {c.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Status + metadata */}
      <div className="mb-6 grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-xs text-muted-foreground">Status</p>
            <div className="mt-1">
              {isReady && (
                <Badge className="gap-1 bg-success/10 text-success dark:bg-emerald-950/30 dark:text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" /> Ready
                </Badge>
              )}
              {isProcessing && (
                <Badge className="gap-1 bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400">
                  <Loader2 className="h-3 w-3 animate-spin" /> Processing
                </Badge>
              )}
              {isFailed && (
                <Badge className="gap-1 bg-destructive/10 text-destructive dark:bg-red-950/30 dark:text-red-400">
                  <AlertCircle className="h-3 w-3" /> Failed
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-xs text-muted-foreground">AI Analysis</p>
            <div className="mt-1">
              {isAnalyzed && (
                <Badge className="gap-1 bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400">
                  <Brain className="h-3 w-3" /> Analyzed
                </Badge>
              )}
              {isAnalyzing && (
                <Badge className="gap-1 bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400">
                  <Loader2 className="h-3 w-3 animate-spin" /> Analyzing
                </Badge>
              )}
              {analysisFailed && (
                <Badge className="gap-1 bg-destructive/10 text-destructive dark:bg-red-950/30 dark:text-red-400">
                  <AlertCircle className="h-3 w-3" /> Failed
                </Badge>
              )}
              {material.analysisStatus === "PENDING" && isReady && (
                <Badge className="gap-1 bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                  Pending
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-xs text-muted-foreground">Topics</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{material._count.materialTopics}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-xs text-muted-foreground">Concepts</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{material._count.materialConcepts}</p>
          </CardContent>
        </Card>
      </div>

      {isFailed && job?.errorMessage && (
        <Card className="mb-6 border-destructive/30 dark:border-red-900/40">
          <CardContent className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-destructive dark:text-red-400">Processing failed</p>
              <p className="text-sm text-muted-foreground mt-1">{job.errorMessage}</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={handleReprocess}>
                Try again
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {isProcessing && (
        <Card className="mb-6 border-warning/30 dark:border-amber-900/40">
          <CardContent className="flex items-center gap-3 py-6">
            <Loader2 className="h-5 w-5 animate-spin text-warning" />
            <div>
              <p className="text-sm font-medium">Processing your material...</p>
              <p className="text-xs text-muted-foreground">
                Extracting text, analyzing structure, and preparing for AI analysis. This usually takes less than a minute.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {isAnalyzing && (
        <Card className="mb-6 border-violet-200 dark:border-violet-900/40">
          <CardContent className="flex items-center gap-3 py-6">
            <Loader2 className="h-5 w-5 animate-spin text-violet-600" />
            <div>
              <p className="text-sm font-medium">AI is analyzing your material...</p>
              <p className="text-xs text-muted-foreground">
                Extracting topics, concepts, key takeaways, and testable content. This takes 10-30 seconds.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {isReady && (
        <Tabs value={activeTab} onValueChange={setUserSelectedTab} className="space-y-4">
          <TabsList>
            {isAnalyzed && (
              <TabsTrigger value="intelligence">
                <Brain className="mr-1.5 h-4 w-4" />
                AI Intelligence
              </TabsTrigger>
            )}
            <TabsTrigger value="knowledge-graph">
              <Link2 className="mr-1.5 h-4 w-4" />
              Knowledge graph
            </TabsTrigger>
            <TabsTrigger value="content">
              <BookOpen className="mr-1.5 h-4 w-4" />
              Content
            </TabsTrigger>
            <TabsTrigger value="chunks">
              <Layers className="mr-1.5 h-4 w-4" />
              Chunks ({material._count.chunks})
            </TabsTrigger>
            <TabsTrigger value="usage">
              <Sparkles className="mr-1.5 h-4 w-4" />
              Usage ({material._count.generatedContents})
            </TabsTrigger>
            <TabsTrigger value="details">
              <Hash className="mr-1.5 h-4 w-4" />
              Details
            </TabsTrigger>
          </TabsList>

          <TabsContent value="knowledge-graph">
            <KnowledgeGraphPanel
              materialId={material.id}
              courseId={material.courseId}
              topics={material.materialTopics}
              concepts={material.materialConcepts}
            />
          </TabsContent>

          {isAnalyzed && insight && (
            <TabsContent value="intelligence">
              <InsightPanel insight={insight} topics={material.materialTopics} concepts={material.materialConcepts} />
            </TabsContent>
          )}

          <TabsContent value="content">
            <Card>
              <CardHeader>
                <CardTitle>Extracted Text Preview</CardTitle>
              </CardHeader>
              <CardContent>
                {material.extractedText ? (
                  <pre className="whitespace-pre-wrap text-sm leading-relaxed max-h-[600px] overflow-y-auto font-sans">
                    {material.extractedText.slice(0, 10000)}
                    {material.extractedText.length > 10000 && (
                      <span className="text-muted-foreground">
                        {"\n\n"}... truncated ({material.extractedText.length.toLocaleString()} characters total)
                      </span>
                    )}
                  </pre>
                ) : (
                  <p className="text-sm text-muted-foreground">No extracted text available.</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="chunks">
            <div className="space-y-3">
              {material.chunks.map((chunk) => (
                <Card key={chunk.id}>
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Badge variant="outline" className="text-[10px]">
                        Chunk {chunk.chunkIndex + 1}
                      </Badge>
                      {chunk.sectionTitle && (
                        <Badge variant="secondary" className="text-[10px]">
                          {chunk.sectionTitle}
                        </Badge>
                      )}
                      {chunk.pageNumber && (
                        <span className="text-[10px] text-muted-foreground">
                          Page {chunk.pageNumber}
                        </span>
                      )}
                      <span className="text-[10px] text-muted-foreground ml-auto">
                        ~{chunk.tokenCount} tokens
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed line-clamp-4">{chunk.text}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="usage">
            {material.generatedContents.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Sparkles className="h-8 w-8 text-zinc-300 mb-3" />
                  <p className="text-sm font-medium">Not used yet</p>
                  <p className="text-xs text-muted-foreground mt-1 text-center max-w-sm">
                    This material hasn&apos;t been used to generate any content yet.
                    {!material.courseId && " Assign it to a course to make it available to students."}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2">
                {material.generatedContents.map((gc) => (
                  <Card key={gc.generatedContent.id}>
                    <CardContent className="flex items-center gap-3 py-3">
                      <Sparkles className="h-4 w-4 text-primary shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {gc.generatedContent.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {gc.generatedContent.type.replace(/_/g, " ")} &middot;{" "}
                          {new Date(gc.generatedContent.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-xs capitalize shrink-0">
                        {gc.generatedContent.type.replace(/_/g, " ")}
                      </Badge>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="details">
            <Card>
              <CardContent className="space-y-4">
                <DetailRow label="File name" value={material.originalFileName} />
                <DetailRow label="File type" value={material.mimeType} />
                <DetailRow label="File size" value={formatSize(material.fileSize)} />
                <DetailRow label="Pages" value={material.pageCount?.toString() ?? "—"} />
                <DetailRow label="Words" value={material.wordCount?.toLocaleString() ?? "—"} />
                <DetailRow label="Chunks" value={material._count.chunks.toString()} />
                <DetailRow label="Course" value={assignedCourse ? `${assignedCourse.code} - ${assignedCourse.title}` : "Not assigned"} />
                <DetailRow
                  label="Uploaded"
                  value={new Date(material.createdAt).toLocaleString()}
                />
                {insight && (
                  <>
                    <DetailRow label="AI Model" value={insight.modelUsed} />
                    <DetailRow label="Analysis Version" value={`v${insight.version}`} />
                    <DetailRow label="Analyzed at" value={new Date(insight.generatedAt).toLocaleString()} />
                  </>
                )}
                {job && (
                  <>
                    <DetailRow label="Parser" value={job.parserUsed ?? "—"} />
                    <DetailRow
                      label="Processing time"
                      value={job.extractionTime ? `${(job.extractionTime / 1000).toFixed(1)}s` : "—"}
                    />
                    <DetailRow
                      label="Total tokens"
                      value={job.totalTokens?.toLocaleString() ?? "—"}
                    />
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}

// ── AI Intelligence Panel ──

function InsightPanel({
  insight,
  topics,
  concepts,
}: {
  insight: MaterialInsight;
  topics: TopicEntry[];
  concepts: ConceptEntry[];
}) {
  const confidencePct = Math.round(insight.confidenceScore * 100);
  const completenessPct = Math.round(insight.completenessScore * 100);
  const warnings = Array.isArray(insight.completenessWarnings) ? insight.completenessWarnings : [];
  const takeaways = Array.isArray(insight.keyTakeaways) ? insight.keyTakeaways : [];
  const testable = Array.isArray(insight.likelyTestablePoints) ? insight.likelyTestablePoints : [];
  const facts = Array.isArray(insight.factsAndFormulas) ? insight.factsAndFormulas : [];

  return (
    <div className="space-y-6">
      {/* Trust indicators */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <MetricCard label="Confidence" value={`${confidencePct}%`} color={confidencePct >= 70 ? "emerald" : confidencePct >= 40 ? "amber" : "red"} />
        <MetricCard label="Completeness" value={`${completenessPct}%`} color={completenessPct >= 70 ? "emerald" : completenessPct >= 40 ? "amber" : "red"} />
        <MetricCard label="Difficulty" value={insight.difficultyLevel} color="blue" />
        <MetricCard label="Study Priority" value={insight.studyPriority ?? "MEDIUM"} color={insight.studyPriority === "HIGH" ? "red" : insight.studyPriority === "LOW" ? "emerald" : "amber"} />
      </div>

      {warnings.length > 0 && (
        <Card className="border-warning/30 dark:border-amber-900/40">
          <CardContent className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-warning dark:text-amber-400">Coverage Warnings</p>
              <ul className="mt-1 space-y-1">
                {warnings.map((w, i) => (
                  <li key={i} className="text-sm text-muted-foreground">{w}</li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" />
            Summary
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Quick Summary</p>
            <p className="text-sm leading-relaxed">{insight.shortSummary}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Detailed Summary</p>
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{insight.detailedSummary}</p>
          </div>
        </CardContent>
      </Card>

      {/* Key Takeaways */}
      {takeaways.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-warning" />
              Key Takeaways ({takeaways.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {takeaways.map((t, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-warning/10 text-warning text-[10px] font-bold dark:bg-amber-950/30 dark:text-amber-400">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{t}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Best-use panel — lets the professor see at a glance what MasterAlp
          thinks this material is best suited for (pre-exam review, deep
          dive, remediation, etc.) and why. */}
      <BestUsePanel insight={insight} />

      {/* Topics */}
      {topics.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-info" />
              What this teaches ({topics.length} topics)
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Each topic shows how many chunks ground it — higher counts
              mean the topic is thoroughly covered by this material.
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {topics.map((topic, i) => {
                const anchorCount = countAnchorChunks(topic.sourceChunks);
                return (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium">{topic.name}</span>
                        <ImportanceBadge importance={topic.importance} />
                        {topic.isInferred && (
                          <Badge variant="outline" className="text-[10px] text-violet-600 border-violet-200 dark:text-violet-400 dark:border-violet-800">
                            Inferred
                          </Badge>
                        )}
                        {anchorCount > 0 && (
                          <Badge variant="outline" className="text-[10px]">
                            {anchorCount} chunk{anchorCount === 1 ? "" : "s"}
                          </Badge>
                        )}
                        {topic.parentTopic && (
                          <span className="text-[10px] text-muted-foreground">under: {topic.parentTopic}</span>
                        )}
                      </div>
                      {topic.description && (
                        <p className="text-xs text-muted-foreground mt-1">{topic.description}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Concepts */}
      {concepts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-violet-500" />
              Extracted Concepts ({concepts.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {concepts.map((concept, i) => (
                <div key={i} className="p-3 rounded-lg bg-muted/50">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium">{concept.name}</span>
                    {concept.category && (
                      <Badge variant="secondary" className="text-[10px]">{concept.category}</Badge>
                    )}
                    {concept.isInferred && (
                      <Badge variant="outline" className="text-[10px] text-violet-600 border-violet-200 dark:text-violet-400 dark:border-violet-800">
                        Inferred
                      </Badge>
                    )}
                  </div>
                  {concept.definition && (
                    <p className="text-xs text-muted-foreground mt-1">{concept.definition}</p>
                  )}
                  {Array.isArray(concept.relatedTopics) && concept.relatedTopics.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {concept.relatedTopics.map((t, j) => (
                        <Badge key={j} variant="outline" className="text-[9px]">{t}</Badge>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Likely Testable */}
      {testable.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Target className="h-4 w-4 text-destructive" />
              Likely Testable Content ({testable.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {testable.map((t, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <Target className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{t}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Facts & Formulas */}
      {facts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Beaker className="h-4 w-4 text-success" />
              Facts, Formulas &amp; Key Data ({facts.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {facts.map((f, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span className="text-success shrink-0">&#8226;</span>
                  <span className="leading-relaxed">{f}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Trust footer */}
      <Card className="border-dashed">
        <CardContent className="flex items-start gap-3">
          <Brain className="h-5 w-5 text-violet-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium">About this analysis</p>
            <p className="text-xs text-muted-foreground mt-1">
              AI extracted {topics.length} topics and {concepts.length} concepts from this material.
              Confidence: {confidencePct}%. Completeness: {completenessPct}%.
              {topics.some((t) => t.isInferred) && " Some topics were inferred from headings and content patterns and may need review."}
              {completenessPct < 50 && " Coverage appears incomplete for this file."}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Model: {insight.modelUsed} &middot; Version: v{insight.version} &middot; Analyzed: {new Date(insight.generatedAt).toLocaleDateString()}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Shared Components ──

function MetricCard({ label, value, color }: { label: string; value: string; color: string }) {
  const colorClasses: Record<string, string> = {
    emerald: "bg-success/10 text-success dark:bg-emerald-950/30 dark:text-emerald-400",
    amber: "bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400",
    red: "bg-destructive/10 text-destructive dark:bg-red-950/30 dark:text-red-400",
    blue: "bg-info/10 text-info dark:bg-blue-950/30 dark:text-blue-400",
    violet: "bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400",
  };

  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="mt-1">
          <Badge className={`gap-1 ${colorClasses[color] ?? colorClasses.blue}`}>
            {value}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}

function ImportanceBadge({ importance }: { importance: string }) {
  const classes: Record<string, string> = {
    HIGH: "bg-destructive/10 text-destructive dark:bg-red-950/30 dark:text-red-400",
    MEDIUM: "bg-warning/10 text-warning dark:bg-amber-950/30 dark:text-amber-400",
    LOW: "bg-success/10 text-success dark:bg-emerald-950/30 dark:text-emerald-400",
  };

  return (
    <Badge className={`text-[10px] ${classes[importance] ?? classes.MEDIUM}`}>
      {importance}
    </Badge>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Count how many chunk anchors a topic/concept entry has. Accepts both
// the new structured array `{id, section, page, idx}[]` and the legacy
// string[] shape so materials analyzed before the v3 upgrade still work.
function countAnchorChunks(
  sourceChunks: ChunkAnchor[] | string[] | null | undefined
): number {
  if (!Array.isArray(sourceChunks)) return 0;
  return sourceChunks.length;
}

const BEST_USE_LABELS: Record<
  string,
  { label: string; description: string; accent: string }
> = {
  PRE_EXAM_REVIEW: {
    label: "Pre-exam review",
    description: "Good for last-mile review before a test — dense and testable",
    accent: "bg-destructive/10 text-destructive",
  },
  REMEDIATION: {
    label: "Remediation",
    description: "Best for filling gaps after a weak assessment result",
    accent: "bg-warning/10 text-warning",
  },
  LECTURE_COMPANION: {
    label: "Lecture companion",
    description: "Pairs with lecture content — good daily reference",
    accent: "bg-info/10 text-info",
  },
  DEEP_DIVE: {
    label: "Deep dive",
    description: "Rigorous, longer-form — use when building expertise",
    accent: "bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400",
  },
  QUICK_REFERENCE: {
    label: "Quick reference",
    description: "Short, scannable — good lookup, light on teaching",
    accent: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
  },
  PRACTICE: {
    label: "Practice drill",
    description: "Has exercises or problem sets — use for hands-on work",
    accent: "bg-success/10 text-success",
  },
  FOUNDATIONAL: {
    label: "Foundational",
    description: "Core concepts required for the rest of the course",
    accent: "bg-primary/10 text-primary",
  },
  SUPPLEMENTARY: {
    label: "Supplementary",
    description: "Extra context — not essential but useful",
    accent: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
  },
};

function BestUsePanel({ insight }: { insight: MaterialInsight }) {
  const uses = Array.isArray(insight.recommendedUses)
    ? insight.recommendedUses
    : [];
  const objectives = Array.isArray(insight.learningObjectives)
    ? insight.learningObjectives
    : [];
  const prerequisites = Array.isArray(insight.prerequisiteTopics)
    ? insight.prerequisiteTopics
    : [];
  const examLikelihood =
    insight.assessmentRelevance?.examLikelihood ?? "MEDIUM";
  const testableDepth = insight.assessmentRelevance?.testableDepth ?? "";

  if (
    uses.length === 0 &&
    objectives.length === 0 &&
    prerequisites.length === 0 &&
    !testableDepth
  ) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          How MasterAlp recommends using this material
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Based on the extracted content, depth, and structure
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {uses.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
              Best for
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {uses.map((u, i) => {
                const cfg = BEST_USE_LABELS[u];
                if (!cfg) {
                  return (
                    <div
                      key={i}
                      className="rounded-lg border bg-muted/30 px-3 py-2"
                    >
                      <p className="text-sm font-medium">{u}</p>
                    </div>
                  );
                }
                return (
                  <div
                    key={i}
                    className="rounded-lg border bg-muted/30 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Badge className={`text-[10px] ${cfg.accent}`}>
                        {cfg.label}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {cfg.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {objectives.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
              Learning objectives
            </p>
            <ul className="space-y-1">
              {objectives.slice(0, 6).map((o, i) => (
                <li key={i} className="text-sm text-muted-foreground flex gap-2">
                  <span className="text-primary">→</span>
                  <span className="leading-relaxed">{o}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {testableDepth && (
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
              Assessment fit
            </p>
            <div className="rounded-lg border bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-2 mb-1">
                <Badge
                  className={`text-[10px] ${
                    examLikelihood === "HIGH"
                      ? "bg-destructive/10 text-destructive"
                      : examLikelihood === "LOW"
                        ? "bg-success/10 text-success"
                        : "bg-warning/10 text-warning"
                  }`}
                >
                  {examLikelihood} exam likelihood
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {testableDepth}
              </p>
            </div>
          </div>
        )}

        {prerequisites.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
              Prerequisites
            </p>
            <div className="flex flex-wrap gap-1.5">
              {prerequisites.map((p, i) => (
                <Badge key={i} variant="outline" className="text-[10px]">
                  {p}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
