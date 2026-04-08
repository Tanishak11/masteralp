"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  BookOpen, Lightbulb, BarChart3, Layers, FolderOpen, Target, Clock, X
} from "lucide-react";

interface Facet {
  name?: string;
  level?: string;
  type?: string;
  use?: string;
  count: number;
}

interface ExploreFacets {
  topics: Facet[];
  concepts: Facet[];
  difficulties: Facet[];
  materialTypes: Facet[];
  modules: Facet[];
  categories: Facet[];
  recommendedUses: Facet[];
}

interface ActiveFilters {
  topic?: string;
  concept?: string;
  difficulty?: string;
  materialType?: string;
  module?: string;
  category?: string;
  recommendedUse?: string;
}

interface ExploreFiltersProps {
  facets: ExploreFacets;
  activeFilters: ActiveFilters;
  onFilterChange: (key: keyof ActiveFilters, value: string | undefined) => void;
  onClearAll: () => void;
}

const DIFFICULTY_LABELS: Record<string, string> = {
  INTRODUCTORY: "Introductory", INTERMEDIATE: "Intermediate", ADVANCED: "Advanced", MIXED: "Mixed",
};

const TYPE_LABELS: Record<string, string> = {
  TEXTBOOK: "Textbook", SLIDES: "Slides", NOTES: "Notes", ARTICLE: "Article",
  PRACTICE_SET: "Practice Set", VIDEO: "Video", OTHER: "Other",
};

const USE_LABELS: Record<string, string> = {
  PRE_EXAM_REVIEW: "Pre-exam review", REMEDIATION: "Remediation",
  LECTURE_COMPANION: "Lecture companion", DEEP_DIVE: "Deep dive",
  QUICK_REFERENCE: "Quick reference", PRACTICE: "Practice",
  FOUNDATIONAL: "Foundational", SUPPLEMENTARY: "Supplementary",
};

export function ExploreFilters({ facets, activeFilters, onFilterChange, onClearAll }: ExploreFiltersProps) {
  const hasActiveFilters = Object.values(activeFilters).some(Boolean);

  return (
    <div className="space-y-5">
      {hasActiveFilters && (
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">Active filters</span>
          <Button variant="ghost" size="sm" onClick={onClearAll} className="h-6 text-xs">
            <X className="h-3 w-3 mr-1" /> Clear all
          </Button>
        </div>
      )}

      {/* Topics */}
      {facets.topics.length > 0 && (
        <FilterSection
          icon={<BookOpen className="h-3.5 w-3.5" />}
          title="Topics"
          items={facets.topics.map((f) => ({ key: f.name!, label: f.name!, count: f.count }))}
          activeKey={activeFilters.topic}
          onSelect={(v) => onFilterChange("topic", activeFilters.topic === v ? undefined : v)}
          limit={8}
        />
      )}

      {/* Concepts */}
      {facets.concepts.length > 0 && (
        <FilterSection
          icon={<Lightbulb className="h-3.5 w-3.5" />}
          title="Concepts"
          items={facets.concepts.map((f) => ({ key: f.name!, label: f.name!, count: f.count }))}
          activeKey={activeFilters.concept}
          onSelect={(v) => onFilterChange("concept", activeFilters.concept === v ? undefined : v)}
          limit={8}
        />
      )}

      {/* Difficulty */}
      {facets.difficulties.length > 0 && (
        <FilterSection
          icon={<BarChart3 className="h-3.5 w-3.5" />}
          title="Difficulty"
          items={facets.difficulties.map((f) => ({ key: f.level!, label: DIFFICULTY_LABELS[f.level!] ?? f.level!, count: f.count }))}
          activeKey={activeFilters.difficulty}
          onSelect={(v) => onFilterChange("difficulty", activeFilters.difficulty === v ? undefined : v)}
        />
      )}

      {/* Material Type */}
      {facets.materialTypes.length > 0 && (
        <FilterSection
          icon={<Layers className="h-3.5 w-3.5" />}
          title="Type"
          items={facets.materialTypes.map((f) => ({ key: f.type!, label: TYPE_LABELS[f.type!] ?? f.type!, count: f.count }))}
          activeKey={activeFilters.materialType}
          onSelect={(v) => onFilterChange("materialType", activeFilters.materialType === v ? undefined : v)}
        />
      )}

      {/* Modules */}
      {facets.modules.length > 0 && (
        <FilterSection
          icon={<FolderOpen className="h-3.5 w-3.5" />}
          title="Module / Unit"
          items={facets.modules.map((f) => ({ key: f.name!, label: f.name!, count: f.count }))}
          activeKey={activeFilters.module}
          onSelect={(v) => onFilterChange("module", activeFilters.module === v ? undefined : v)}
          limit={6}
        />
      )}

      {/* Recommended Use */}
      {facets.recommendedUses.length > 0 && (
        <FilterSection
          icon={<Target className="h-3.5 w-3.5" />}
          title="Best for"
          items={facets.recommendedUses.map((f) => ({ key: f.use!, label: USE_LABELS[f.use!] ?? f.use!, count: f.count }))}
          activeKey={activeFilters.recommendedUse}
          onSelect={(v) => onFilterChange("recommendedUse", activeFilters.recommendedUse === v ? undefined : v)}
        />
      )}

      {/* Categories */}
      {facets.categories.length > 0 && (
        <FilterSection
          icon={<Clock className="h-3.5 w-3.5" />}
          title="Subject"
          items={facets.categories.map((f) => ({ key: f.name!, label: f.name!, count: f.count }))}
          activeKey={activeFilters.category}
          onSelect={(v) => onFilterChange("category", activeFilters.category === v ? undefined : v)}
          limit={6}
        />
      )}
    </div>
  );
}

function FilterSection({
  icon, title, items, activeKey, onSelect, limit,
}: {
  icon: React.ReactNode;
  title: string;
  items: { key: string; label: string; count: number }[];
  activeKey?: string;
  onSelect: (key: string) => void;
  limit?: number;
}) {
  const displayed = limit ? items.slice(0, limit) : items;
  const hasMore = limit ? items.length > limit : false;

  return (
    <div>
      <div className="flex items-center gap-1.5 mb-2">
        <span className="text-muted-foreground">{icon}</span>
        <h4 className="text-xs font-semibold text-foreground">{title}</h4>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {displayed.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelect(item.key)}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
              activeKey === item.key
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            )}
          >
            {item.label}
            <Badge variant="secondary" className="h-4 px-1 text-[9px] bg-black/5 dark:bg-white/10 text-inherit">
              {item.count}
            </Badge>
          </button>
        ))}
        {hasMore && (
          <span className="self-center text-[10px] text-muted-foreground">
            +{items.length - (limit ?? 0)} more
          </span>
        )}
      </div>
    </div>
  );
}
