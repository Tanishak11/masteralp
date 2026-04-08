"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { UploadDropzone } from "@/components/features/materials/upload-dropzone";
import { MaterialIntelligenceCard } from "@/components/features/materials/material-intelligence-card";
import { ExploreFilters } from "@/components/features/materials/explore-filters";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FileText, Plus, Search, Sparkles, Brain, BookOpen, Target,
  AlertTriangle, TrendingUp, Clock, Zap, GraduationCap,
} from "lucide-react";
import { toast } from "sonner";

interface ExploreItem {
  id: string;
  title: string;
  description: string | null;
  materialType: string;
  mimeType: string;
  fileSize: number;
  difficulty: string | null;
  estimatedStudyMins: number | null;
  qualityScore: number | null;
  moduleOrUnit: string | null;
  chapterRef: string | null;
  recommendedUses: string[];
  processingStatus: string;
  analysisStatus: string;
  createdAt: string;
  courseId: string | null;
  owner: { name: string; role: string } | null;
  insight: {
    shortSummary: string;
    confidenceScore: number;
    difficultyLevel: string;
    contentCategory: string | null;
    contentTags: string[];
    studyPriority: string | null;
    assessmentRelevance: { examLikelihood: string } | null;
    estimatedStudyMins: number | null;
    learningObjectives: string[];
  } | null;
  topics: { name: string; importance: string }[];
  concepts: { name: string; category: string | null }[];
  folder: { name: string; color: string | null } | null;
  _count: { chunks: number; generatedContents: number };
  relevanceScore?: number;
}

interface ExploreFacets {
  topics: { name: string; count: number }[];
  concepts: { name: string; count: number }[];
  difficulties: { level: string; count: number }[];
  materialTypes: { type: string; count: number }[];
  modules: { name: string; count: number }[];
  categories: { name: string; count: number }[];
  recommendedUses: { use: string; count: number }[];
}

interface Recommendations {
  weakTopicMaterials: ExploreItem[];
  preAssessmentMaterials: ExploreItem[];
  remediationMaterials: ExploreItem[];
  recentlyRelevant: ExploreItem[];
}

export default function StudentMaterialsPage() {
  const router = useRouter();
  const [materials, setMaterials] = useState<ExploreItem[]>([]);
  const [facets, setFacets] = useState<ExploreFacets>({ topics: [], concepts: [], difficulties: [], materialTypes: [], modules: [], categories: [], recommendedUses: [] });
  const [recommendations, setRecommendations] = useState<Recommendations | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"recommended" | "browse" | "upload">("recommended");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<string>("relevance");
  const [showUpload, setShowUpload] = useState(false);
  const [totalCount, setTotalCount] = useState(0);

  const [filters, setFilters] = useState<{
    topic?: string; concept?: string; difficulty?: string;
    materialType?: string; module?: string; category?: string;
    recommendedUse?: string;
  }>({});

  const [renameDialog, setRenameDialog] = useState<{ id: string; title: string } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const fetchMaterials = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (sortBy) params.set("sortBy", sortBy);
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });

      const [exploreRes, recsRes] = await Promise.all([
        fetch(`/api/materials/explore?${params}`),
        fetch("/api/materials/recommendations"),
      ]);

      if (exploreRes.ok) {
        const data = await exploreRes.json();
        setMaterials(data.materials ?? []);
        setFacets(data.facets ?? { topics: [], concepts: [], difficulties: [], materialTypes: [], modules: [], categories: [], recommendedUses: [] });
        setTotalCount(data.totalCount ?? 0);
      }
      if (recsRes.ok) {
        setRecommendations(await recsRes.json());
      }
    } catch {
      toast.error("Failed to load materials");
    } finally {
      setLoading(false);
    }
  }, [search, sortBy, filters]);

  useEffect(() => { fetchMaterials(); }, [fetchMaterials]);

  useEffect(() => {
    const interval = setInterval(() => {
      const hasProcessing = materials.some((m) => m.processingStatus === "PROCESSING" || m.processingStatus === "PENDING");
      if (hasProcessing) fetchMaterials();
    }, 5000);
    return () => clearInterval(interval);
  }, [materials, fetchMaterials]);

  const handleRename = async () => {
    if (!renameDialog || !renameValue.trim()) return;
    const res = await fetch(`/api/materials/${renameDialog.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: renameValue }),
    });
    if (res.ok) { toast.success("Renamed"); setRenameDialog(null); fetchMaterials(); }
    else toast.error("Failed to rename");
  };

  const handleDelete = async () => {
    if (!deleteConfirm) return;
    const res = await fetch(`/api/materials/${deleteConfirm}`, { method: "DELETE" });
    if (res.ok) { toast.success("Material deleted"); setDeleteConfirm(null); fetchMaterials(); }
    else toast.error("Failed to delete");
  };

  const handleReprocess = async (id: string) => {
    const res = await fetch(`/api/materials/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reprocess" }),
    });
    if (res.ok) { toast.success("Reprocessing started"); fetchMaterials(); }
  };

  const handleFilterChange = (key: string, value: string | undefined) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    if (viewMode === "recommended") setViewMode("browse");
  };

  const clearAllFilters = () => setFilters({});

  const hasRecommendations = recommendations && (
    recommendations.weakTopicMaterials.length > 0 ||
    recommendations.preAssessmentMaterials.length > 0 ||
    recommendations.remediationMaterials.length > 0
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2"><Skeleton className="h-7 w-36" /><Skeleton className="h-4 w-72" /></div>
          <div className="flex gap-2"><Skeleton className="h-9 w-36" /><Skeleton className="h-9 w-24" /></div>
        </div>
        <div className="grid grid-cols-3 gap-3">{Array.from({ length: 3 }).map((_, i) => (<Skeleton key={i} className="h-32 rounded-xl" />))}</div>
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => (<Skeleton key={i} className="h-24 rounded-xl" />))}</div>
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Study Materials" description="Your intelligent content library. Materials are organized by what's inside them — not just filenames.">
        <Button variant="outline" size="sm" onClick={() => router.push("/student/materials/generate")}>
          <Sparkles className="mr-2 h-4 w-4" />Generate
        </Button>
        <Button size="sm" onClick={() => setShowUpload(!showUpload)}>
          <Plus className="mr-2 h-4 w-4" />Upload
        </Button>
      </PageHeader>

      {showUpload && (
        <Card className="mb-6">
          <CardContent className="pt-6">
            <UploadDropzone folderId={null} onUploadComplete={() => { fetchMaterials(); setShowUpload(false); }} />
          </CardContent>
        </Card>
      )}

      {totalCount === 0 && !hasRecommendations && !showUpload ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-100 to-blue-100 dark:from-violet-950/30 dark:to-blue-950/30">
              <Brain className="h-7 w-7 text-violet-600 dark:text-violet-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">Your content library is empty</h3>
            <p className="max-w-md text-center text-sm text-muted-foreground">
              Upload your lecture notes, textbooks, or study guides. Atlas will analyze them and organize everything by topic, concept, and difficulty — so you can find exactly what you need when you need it.
            </p>
            <div className="mt-5 flex gap-3">
              <Button onClick={() => setShowUpload(true)}>
                <Plus className="mr-2 h-4 w-4" />Upload materials
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Navigation tabs */}
          <div className="mb-4 flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as "recommended" | "browse")}>
              <TabsList>
                <TabsTrigger value="recommended" className="text-xs gap-1.5">
                  <Zap className="h-3.5 w-3.5" />For You
                </TabsTrigger>
                <TabsTrigger value="browse" className="text-xs gap-1.5">
                  <BookOpen className="h-3.5 w-3.5" />Browse All
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <Badge variant="secondary" className="text-[11px]">
              <FileText className="h-3 w-3 mr-1" />{totalCount} materials available
            </Badge>
          </div>

          {/* Recommended view */}
          {viewMode === "recommended" && (
            <div className="space-y-6">
              {recommendations?.weakTopicMaterials && recommendations.weakTopicMaterials.length > 0 && (
                <RecommendationSection
                  icon={<AlertTriangle className="h-4 w-4 text-amber-500" />}
                  title="Review Your Weak Topics"
                  description="These materials cover topics you're struggling with. Reviewing them can help fill knowledge gaps."
                  materials={recommendations.weakTopicMaterials}
                  onTopicClick={(topic) => { handleFilterChange("topic", topic); }}
                />
              )}

              {recommendations?.preAssessmentMaterials && recommendations.preAssessmentMaterials.length > 0 && (
                <RecommendationSection
                  icon={<Target className="h-4 w-4 text-rose-500" />}
                  title="Prepare for Upcoming Assessments"
                  description="These materials are highly relevant to your upcoming quizzes and exams."
                  materials={recommendations.preAssessmentMaterials}
                />
              )}

              {recommendations?.remediationMaterials && recommendations.remediationMaterials.length > 0 && (
                <RecommendationSection
                  icon={<TrendingUp className="h-4 w-4 text-emerald-500" />}
                  title="Remediation & Foundation"
                  description="Foundational materials that can help you build a stronger base."
                  materials={recommendations.remediationMaterials}
                />
              )}

              {recommendations?.recentlyRelevant && recommendations.recentlyRelevant.length > 0 && (
                <RecommendationSection
                  icon={<Clock className="h-4 w-4 text-blue-500" />}
                  title="Recently Added"
                  description="The latest materials from your courses."
                  materials={recommendations.recentlyRelevant}
                />
              )}

              {!hasRecommendations && (
                <Card>
                  <CardContent className="flex flex-col items-center py-12">
                    <Sparkles className="h-8 w-8 text-muted-foreground mb-3" />
                    <p className="text-sm text-muted-foreground text-center max-w-sm">
                      Personalized recommendations will appear here once you have assessment results and materials to analyze. Try the Browse tab to explore all available materials.
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* Browse view */}
          {viewMode === "browse" && (
            <>
              <div className="mb-4 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input placeholder="Search by title, topic, concept..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
                </div>
                <Select value={sortBy} onValueChange={(v) => setSortBy(v ?? "relevance")}>
                  <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="relevance">Best quality</SelectItem>
                    <SelectItem value="recent">Most recent</SelectItem>
                    <SelectItem value="difficulty">Difficulty</SelectItem>
                    <SelectItem value="studyTime">Study time</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6">
                <aside className="hidden lg:block">
                  <Card>
                    <CardContent className="pt-5 pb-4">
                      <ExploreFilters facets={facets} activeFilters={filters} onFilterChange={handleFilterChange} onClearAll={clearAllFilters} />
                    </CardContent>
                  </Card>
                </aside>

                <div className="space-y-3">
                  {/* Mobile filter pills */}
                  <div className="lg:hidden flex flex-wrap gap-1.5 mb-2">
                    {facets.topics.slice(0, 6).map((t) => (
                      <button key={t.name} type="button" onClick={() => handleFilterChange("topic", filters.topic === t.name ? undefined : t.name)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${filters.topic === t.name ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                      >{t.name}</button>
                    ))}
                  </div>

                  {materials.length === 0 ? (
                    <div className="text-center py-16">
                      <Search className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
                      <p className="text-sm text-muted-foreground">No materials match your search.</p>
                      <Button variant="ghost" size="sm" className="mt-2" onClick={() => { clearAllFilters(); setSearch(""); }}>Clear filters</Button>
                    </div>
                  ) : (
                    materials.map((m) => (
                      <MaterialIntelligenceCard
                        key={m.id}
                        {...m}
                        basePath="/student/materials"
                        readOnly={m.owner?.role === "PROFESSOR"}
                        onRename={(id) => { const mat = materials.find((x) => x.id === id); if (mat) { setRenameValue(mat.title); setRenameDialog({ id, title: mat.title }); } }}
                        onDelete={(id) => setDeleteConfirm(id)}
                        onReprocess={handleReprocess}
                      />
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* Dialogs */}
      <Dialog open={!!renameDialog} onOpenChange={() => setRenameDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename material</DialogTitle></DialogHeader>
          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} placeholder="Material title" onKeyDown={(e) => e.key === "Enter" && handleRename()} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameDialog(null)}>Cancel</Button>
            <Button onClick={handleRename}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete material?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This will permanently delete the material and all processed data.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RecommendationSection({
  icon, title, description, materials, onTopicClick,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  materials: ExploreItem[];
  onTopicClick?: (topic: string) => void;
}) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <h2 className="text-sm font-semibold">{title}</h2>
        <Badge variant="secondary" className="text-[10px]">{materials.length}</Badge>
      </div>
      <p className="text-xs text-muted-foreground mb-3">{description}</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {materials.slice(0, 4).map((m) => (
          <MaterialIntelligenceCard
            key={m.id}
            {...m}
            basePath="/student/materials"
            readOnly={m.owner?.role === "PROFESSOR"}
            compact
          />
        ))}
      </div>
      {materials.length > 4 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {materials.slice(4).map((m) => (
            <MaterialIntelligenceCard
              key={m.id}
              {...m}
              basePath="/student/materials"
              readOnly={m.owner?.role === "PROFESSOR"}
              compact
            />
          ))}
        </div>
      )}
    </div>
  );
}
