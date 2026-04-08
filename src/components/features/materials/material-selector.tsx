"use client";

import { useState, useEffect, useCallback } from "react";
import { Check, FileText, FolderOpen, Loader2, Search, GraduationCap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface MaterialItem {
  id: string;
  title: string;
  originalFileName: string;
  mimeType: string;
  processingStatus: string;
  wordCount?: number | null;
  pageCount?: number | null;
  folder?: { id: string; name: string; color?: string | null } | null;
  ownerRole?: "professor" | "student";
  ownerName?: string;
}

interface MaterialSelectorProps {
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  maxSelection?: number;
  courseId?: string;
  includeProfessorMaterials?: boolean;
}

export function MaterialSelector({
  selectedIds,
  onSelectionChange,
  maxSelection,
  courseId,
  includeProfessorMaterials,
}: MaterialSelectorProps) {
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [folders, setFolders] = useState<{ id: string; name: string; color?: string | null; _count: { materials: number } }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const fetches: Promise<unknown>[] = [
      fetch("/api/materials?status=READY").then((r) => r.json()),
      fetch("/api/materials/folders").then((r) => r.json()),
    ];

    if (includeProfessorMaterials && courseId) {
      fetches.push(
        fetch(`/api/materials?status=READY&courseId=${courseId}&scope=professor`).then((r) => r.json())
      );
    }

    Promise.all(fetches).then(([mats, flds, profMats]) => {
      const ownMaterials = (Array.isArray(mats) ? mats : []).map((m: MaterialItem) => ({
        ...m,
        ownerRole: "student" as const,
      }));
      const professorMaterials = (Array.isArray(profMats) ? profMats : []).map((m: MaterialItem) => ({
        ...m,
        ownerRole: "professor" as const,
      }));
      const existingIds = new Set(ownMaterials.map((m: MaterialItem) => m.id));
      const combined = [
        ...ownMaterials,
        ...professorMaterials.filter((m: MaterialItem) => !existingIds.has(m.id)),
      ];
      setMaterials(combined);
      setFolders(Array.isArray(flds) ? flds : []);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [courseId, includeProfessorMaterials]);

  const toggle = useCallback(
    (id: string) => {
      if (selectedIds.includes(id)) {
        onSelectionChange(selectedIds.filter((s) => s !== id));
      } else {
        if (maxSelection && selectedIds.length >= maxSelection) return;
        onSelectionChange([...selectedIds, id]);
      }
    },
    [selectedIds, onSelectionChange, maxSelection]
  );

  const selectFolder = useCallback(
    (folderId: string) => {
      const folderMaterials = materials.filter((m) => m.folder?.id === folderId);
      const folderIds = folderMaterials.map((m) => m.id);
      const allSelected = folderIds.every((id) => selectedIds.includes(id));

      if (allSelected) {
        onSelectionChange(selectedIds.filter((id) => !folderIds.includes(id)));
      } else {
        const newIds = [...new Set([...selectedIds, ...folderIds])];
        onSelectionChange(maxSelection ? newIds.slice(0, maxSelection) : newIds);
      }
    },
    [materials, selectedIds, onSelectionChange, maxSelection]
  );

  const selectAll = useCallback(() => {
    const readyIds = materials.map((m) => m.id);
    const allSelected = readyIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      onSelectionChange([]);
    } else {
      onSelectionChange(maxSelection ? readyIds.slice(0, maxSelection) : readyIds);
    }
  }, [materials, selectedIds, onSelectionChange, maxSelection]);

  const filtered = search
    ? materials.filter(
        (m) =>
          m.title.toLowerCase().includes(search.toLowerCase()) ||
          m.originalFileName.toLowerCase().includes(search.toLowerCase())
      )
    : materials;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (materials.length === 0) {
    return (
      <div className="text-center py-8">
        <FileText className="mx-auto h-8 w-8 text-zinc-300 mb-2" />
        <p className="text-sm text-muted-foreground">No materials uploaded yet.</p>
        <p className="text-xs text-muted-foreground mt-1">
          Upload your course materials first, then come back to generate content.
        </p>
      </div>
    );
  }

  const usedFolders = folders.filter((f) =>
    materials.some((m) => m.folder?.id === f.id)
  );
  const unfolderedMaterials = filtered.filter((m) => !m.folder);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search materials..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <button
          type="button"
          onClick={selectAll}
          className="text-xs text-primary hover:underline whitespace-nowrap"
        >
          {selectedIds.length === materials.length ? "Deselect all" : "Select all"}
        </button>
      </div>

      <div className="text-xs text-muted-foreground">
        {selectedIds.length} of {materials.length} selected
      </div>

      {usedFolders.map((folder) => {
        const folderMaterials = filtered.filter((m) => m.folder?.id === folder.id);
        if (folderMaterials.length === 0) return null;
        const allSelected = folderMaterials.every((m) => selectedIds.includes(m.id));

        return (
          <div key={folder.id} className="space-y-1">
            <button
              type="button"
              onClick={() => selectFolder(folder.id)}
              className="flex items-center gap-2 w-full text-left px-2 py-1.5 rounded-lg hover:bg-muted/50 transition-colors"
            >
              <div
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded border transition-colors",
                  allSelected
                    ? "bg-primary border-primary text-primary-foreground"
                    : "border-border"
                )}
              >
                {allSelected && <Check className="h-3 w-3" />}
              </div>
              <FolderOpen className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">{folder.name}</span>
              <span className="text-xs text-muted-foreground ml-auto">
                {folderMaterials.length} file{folderMaterials.length !== 1 ? "s" : ""}
              </span>
            </button>
            <div className="pl-6 space-y-1">
              {folderMaterials.map((m) => (
                <MaterialRow
                  key={m.id}
                  material={m}
                  selected={selectedIds.includes(m.id)}
                  onToggle={() => toggle(m.id)}
                />
              ))}
            </div>
          </div>
        );
      })}

      {unfolderedMaterials.length > 0 && (
        <div className="space-y-1">
          {usedFolders.length > 0 && (
            <p className="text-xs text-muted-foreground px-2 pt-2">Unfiled</p>
          )}
          {unfolderedMaterials.map((m) => (
            <MaterialRow
              key={m.id}
              material={m}
              selected={selectedIds.includes(m.id)}
              onToggle={() => toggle(m.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function MaterialRow({
  material,
  selected,
  onToggle,
}: {
  material: MaterialItem;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        "flex items-center gap-3 w-full text-left px-3 py-2.5 rounded-lg border transition-all",
        selected
          ? "border-primary/30 bg-primary/5"
          : "border-transparent hover:bg-muted/50"
      )}
    >
      <div
        className={cn(
          "flex h-4 w-4 items-center justify-center rounded border transition-colors shrink-0",
          selected
            ? "bg-primary border-primary text-primary-foreground"
            : "border-border"
        )}
      >
        {selected && <Check className="h-3 w-3" />}
      </div>
      <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{material.title}</p>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {material.pageCount && <span>{material.pageCount}p</span>}
          {material.wordCount && <span>{material.wordCount.toLocaleString()} words</span>}
        </div>
      </div>
      {material.ownerRole === "professor" && (
        <Badge variant="secondary" className="text-[10px] shrink-0 gap-1 text-indigo-700 bg-indigo-50 dark:text-indigo-400 dark:bg-indigo-950/30">
          <GraduationCap className="h-2.5 w-2.5" />
          Professor
        </Badge>
      )}
      <Badge variant="secondary" className="text-[10px] shrink-0">
        {material.mimeType.split("/").pop()?.toUpperCase()}
      </Badge>
    </button>
  );
}
