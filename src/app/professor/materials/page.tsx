"use client";

import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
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
  FileText, Plus, Search, Brain, Target,
  BarChart3, Layers, AlertTriangle, CheckCircle2, Sparkles,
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
  studentUse: boolean;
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

interface CoverageData {
  coverageScore: number;
  totalTopics: number;
  coveredTopics: number;
  totalConcepts: number;
  coveredConcepts: number;
  uncoveredTopics: { id: string; name: string }[];
  uncoveredConcepts: { id: string; name: string }[];
  materialCount: number;
}

interface Course { id: string; title: string; code: string; }

// Three-way filter state for the Content Library so professors can slice
// by scope without confusion:
//   "all"          — every material the professor can see (general + courses)
//   "general"      — only materials NOT assigned to a course
//   "<courseId>"   — only materials assigned to that specific course
type ScopeFilter = "all" | "general" | string;

export default function ProfessorMaterialsPage() {
  const searchParams = useSearchParams();
  // Preset the scope from the URL (`?courseId=...`) so the legacy
  // course-materials page can redirect here and land on the right view.
  const urlCourseId = searchParams.get("courseId");

  const [materials, setMaterials] = useState<ExploreItem[]>([]);
  const [facets, setFacets] = useState<ExploreFacets>({ topics: [], concepts: [], difficulties: [], materialTypes: [], modules: [], categories: [], recommendedUses: [] });
  const [courses, setCourses] = useState<Course[]>([]);
  const [coverage, setCoverage] = useState<CoverageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"browse" | "coverage">("browse");
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<ScopeFilter>(urlCourseId ?? "all");
  const [sortBy, setSortBy] = useState<string>("relevance");
  const [showUpload, setShowUpload] = useState(false);
  const [uploadCourseId, setUploadCourseId] = useState<string | null>(
    urlCourseId ?? null
  );
  const [totalCount, setTotalCount] = useState(0);

  // Derived boolean: when true, we only want materials with courseId=null.
  // The fetch below passes `scope=general` to the API.
  const courseFilter =
    scope === "all" || scope === "general" ? null : scope;
  const generalOnly = scope === "general";

  const [filters, setFilters] = useState<{
    topic?: string; concept?: string; difficulty?: string;
    materialType?: string; module?: string; category?: string;
    recommendedUse?: string;
  }>({});

  const [renameDialog, setRenameDialog] = useState<{ id: string; title: string } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/professor/courses")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setCourses(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const fetchMaterials = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (courseFilter) params.set("courseId", courseFilter);
      if (generalOnly) params.set("scope", "general");
      if (sortBy) params.set("sortBy", sortBy);
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });

      const res = await fetch(`/api/materials/explore?${params}`);
      if (res.ok) {
        const data = await res.json();
        setMaterials(data.materials ?? []);
        setFacets(data.facets ?? { topics: [], concepts: [], difficulties: [], materialTypes: [], modules: [], categories: [], recommendedUses: [] });
        setTotalCount(data.totalCount ?? 0);
      }
    } catch {
      toast.error("Failed to load materials");
    } finally {
      setLoading(false);
    }
  }, [search, courseFilter, generalOnly, sortBy, filters]);

  useEffect(() => { fetchMaterials(); }, [fetchMaterials]);

  useEffect(() => {
    if (!courseFilter) { setCoverage(null); return; }
    fetch(`/api/materials/coverage?courseId=${courseFilter}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setCoverage)
      .catch(() => setCoverage(null));
  }, [courseFilter]);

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

  const handleToggleStudentUse = async (id: string, next: boolean) => {
    // Optimistic update so the card flips immediately; re-fetch below
    // reconciles if the server rejects it for some reason.
    setMaterials((prev) =>
      prev.map((m) => (m.id === id ? { ...m, studentUse: next } : m))
    );
    const res = await fetch(`/api/materials/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentUse: next }),
    });
    if (res.ok) {
      toast.success(
        next
          ? "Material will be used by student-side AI"
          : "Material hidden from student-side AI"
      );
    } else {
      toast.error("Could not update. Refreshing.");
      fetchMaterials();
    }
  };

  const handleFilterChange = (key: string, value: string | undefined) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const clearAllFilters = () => setFilters({});

  const analyzedCount = materials.filter((m) => m.analysisStatus === "COMPLETED").length;
  const highExamCount = materials.filter((m) => m.insight?.assessmentRelevance?.examLikelihood === "HIGH").length;
  const totalStudyMins = materials.reduce((sum, m) => sum + (m.estimatedStudyMins ?? 0), 0);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2"><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-80" /></div>
          <Skeleton className="h-9 w-24" />
        </div>
        <div className="grid grid-cols-4 gap-3">{Array.from({ length: 4 }).map((_, i) => (<Skeleton key={i} className="h-20 rounded-xl" />))}</div>
        <div className="grid grid-cols-[260px_1fr] gap-6">
          <Skeleton className="h-96 rounded-xl" />
          <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => (<Skeleton key={i} className="h-24 rounded-xl" />))}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Content Library"
        description="Your intelligent academic content system. Upload materials and MasterAlp organizes them by topic, concept, difficulty, and relevance."
      >
        <Button size="sm" onClick={() => setShowUpload(!showUpload)}>
          <Plus className="mr-2 h-4 w-4" />Upload
        </Button>
      </PageHeader>

      {showUpload && (
        <Card className="mb-6">
          <CardContent className="space-y-4">
            {courses.length > 0 && (
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium whitespace-nowrap">Assign to course:</label>
                <Select value={uploadCourseId ?? "none"} onValueChange={(v) => setUploadCourseId(v === "none" ? null : v)}>
                  <SelectTrigger className="w-64"><SelectValue placeholder="No course (general)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No course (general)</SelectItem>
                    {courses.map((c) => (<SelectItem key={c.id} value={c.id}>{c.code} - {c.title}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <UploadDropzone folderId={null} courseId={uploadCourseId} onUploadComplete={() => { fetchMaterials(); setShowUpload(false); }} />
          </CardContent>
        </Card>
      )}

      {materials.length === 0 && Object.values(filters).every((v) => !v) && !search ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-100 to-blue-100 dark:from-violet-950/30 dark:to-blue-950/30">
              <Brain className="h-6 w-6 text-violet-600 dark:text-violet-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">Build your content library</h3>
            <p className="max-w-md text-center text-sm text-muted-foreground">
              Upload course materials and MasterAlp will analyze them — extracting topics, concepts, difficulty levels, and learning objectives. Your materials become an intelligent content system that powers study plans, assessments, and remediation.
            </p>
            <Button className="mt-5" onClick={() => setShowUpload(true)}>
              <Plus className="mr-2 h-4 w-4" />Upload your first material
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Intelligence stats */}
          <div className="mb-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard icon={<FileText className="h-4 w-4" />} label="Materials" value={totalCount} color="zinc" />
            <StatCard icon={<Brain className="h-4 w-4" />} label="AI Analyzed" value={analyzedCount} color="violet" />
            <StatCard icon={<Target className="h-4 w-4" />} label="High Exam Relevance" value={highExamCount} color="rose" />
            <StatCard icon={<BarChart3 className="h-4 w-4" />} label="Total Study Time" value={`${Math.round(totalStudyMins / 60)}h ${totalStudyMins % 60}m`} color="blue" />
          </div>

          {/* View mode + search + course filter */}
          <div className="mb-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search by title, topic, concept, or keyword..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
            </div>
            <div className="flex gap-2 flex-wrap">
              {courses.length > 0 && (
                <Select value={scope} onValueChange={(v) => setScope(v ?? "all")}>
                  <SelectTrigger className="w-52 h-9"><SelectValue placeholder="All materials" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All materials</SelectItem>
                    <SelectItem value="general">General (unassigned)</SelectItem>
                    {courses.map((c) => (<SelectItem key={c.id} value={c.id}>{c.code}</SelectItem>))}
                  </SelectContent>
                </Select>
              )}
              <Select value={sortBy} onValueChange={(v) => setSortBy(v ?? "relevance")}>
                <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="relevance">Best quality</SelectItem>
                  <SelectItem value="recent">Most recent</SelectItem>
                  <SelectItem value="difficulty">Difficulty</SelectItem>
                  <SelectItem value="studyTime">Study time</SelectItem>
                </SelectContent>
              </Select>
              {courseFilter && (
                <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as "browse" | "coverage")}>
                  <TabsList className="h-9">
                    <TabsTrigger value="browse" className="text-xs">Browse</TabsTrigger>
                    <TabsTrigger value="coverage" className="text-xs">Coverage</TabsTrigger>
                  </TabsList>
                </Tabs>
              )}
            </div>
          </div>

          {/* Coverage view */}
          {viewMode === "coverage" && coverage && courseFilter && (
            <CoveragePanel coverage={coverage} courseName={courses.find((c) => c.id === courseFilter)?.code ?? ""} />
          )}

          {/* Main content: filters + materials */}
          {viewMode === "browse" && (
            <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
              {/* Faceted filters sidebar */}
              <aside className="hidden lg:block">
                <Card>
                  <CardContent className="pb-4">
                    <ExploreFilters facets={facets} activeFilters={filters} onFilterChange={handleFilterChange} onClearAll={clearAllFilters} />
                  </CardContent>
                </Card>
              </aside>

              {/* Materials list */}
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
                    <Sparkles className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
                    <p className="text-sm text-muted-foreground">No materials match your filters.</p>
                    <Button variant="ghost" size="sm" className="mt-2" onClick={clearAllFilters}>Clear filters</Button>
                  </div>
                ) : (
                  materials.map((m) => (
                    <MaterialIntelligenceCard
                      key={m.id}
                      {...m}
                      basePath="/professor/materials"
                      onRename={(id) => { const mat = materials.find((x) => x.id === id); if (mat) { setRenameValue(mat.title); setRenameDialog({ id, title: mat.title }); } }}
                      onDelete={(id) => setDeleteConfirm(id)}
                      onReprocess={handleReprocess}
                      onToggleStudentUse={handleToggleStudentUse}
                    />
                  ))
                )}
              </div>
            </div>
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
          <p className="text-sm text-muted-foreground">This will permanently delete the material and all its analyzed data. Generated content that used it will retain a reference.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string | number; color: string }) {
  const colorMap: Record<string, string> = {
    zinc: "bg-zinc-50 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400",
    violet: "bg-violet-50 text-violet-600 dark:bg-violet-950/30 dark:text-violet-400",
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-950/30 dark:text-rose-400",
    blue: "bg-info/10 text-info dark:bg-blue-950/30 dark:text-blue-400",
    emerald: "bg-success/10 text-success dark:bg-emerald-950/30 dark:text-emerald-400",
  };
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${colorMap[color]}`}>{icon}</div>
        <div>
          <p className="text-lg font-semibold leading-none">{value}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function CoveragePanel({ coverage, courseName }: { coverage: CoverageData; courseName: string }) {
  const pct = Math.round(coverage.coverageScore * 100);
  return (
    <div className="mb-6 space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4" />
            Content Coverage for {courseName}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
            <div>
              <p className="text-2xl font-bold">{pct}%</p>
              <p className="text-xs text-muted-foreground">Overall coverage</p>
            </div>
            <div>
              <p className="text-2xl font-bold">{coverage.coveredTopics}/{coverage.totalTopics}</p>
              <p className="text-xs text-muted-foreground">Topics covered</p>
            </div>
            <div>
              <p className="text-2xl font-bold">{coverage.coveredConcepts}/{coverage.totalConcepts}</p>
              <p className="text-xs text-muted-foreground">Concepts covered</p>
            </div>
            <div>
              <p className="text-2xl font-bold">{coverage.materialCount}</p>
              <p className="text-xs text-muted-foreground">Course materials</p>
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-muted overflow-hidden mb-4">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>

          {coverage.uncoveredTopics.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold flex items-center gap-1.5 mb-2">
                <AlertTriangle className="h-4 w-4 text-warning" />
                Uncovered Topics ({coverage.uncoveredTopics.length})
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {coverage.uncoveredTopics.map((t) => (
                  <Badge key={t.id} variant="outline" className="text-[11px] text-warning border-warning/30 dark:text-amber-400 dark:border-amber-800">
                    {t.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          {coverage.uncoveredConcepts.length > 0 && (
            <div className="mt-3">
              <h4 className="text-xs font-semibold flex items-center gap-1.5 mb-2">
                <AlertTriangle className="h-4 w-4 text-warning" />
                Uncovered Concepts ({coverage.uncoveredConcepts.length})
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {coverage.uncoveredConcepts.map((c) => (
                  <Badge key={c.id} variant="outline" className="text-[11px] text-warning border-warning/30 dark:text-amber-400 dark:border-amber-800">
                    {c.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          {coverage.uncoveredTopics.length === 0 && coverage.uncoveredConcepts.length === 0 && (
            <div className="flex items-center gap-2 text-sm text-success dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              All course topics and concepts are covered by uploaded materials.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
