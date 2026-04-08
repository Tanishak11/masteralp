"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Plus, X, BookOpen, Lightbulb, BookMarked, Target, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface TaxonomyItem {
  id: string;
  name?: string;
  code?: string;
  description?: string;
  number?: number;
}

interface TaxonomyData {
  topics: TaxonomyItem[];
  concepts: TaxonomyItem[];
  chapters: TaxonomyItem[];
  objectives: TaxonomyItem[];
}

const sections = [
  { key: "topic" as const, label: "Topics", plural: "topics", icon: BookOpen, description: "High-level subject areas covered in the course" },
  { key: "concept" as const, label: "Concepts", plural: "concepts", icon: Lightbulb, description: "Specific concepts within topics" },
  { key: "chapter" as const, label: "Chapters", plural: "chapters", icon: BookMarked, description: "Textbook or course material chapters" },
  { key: "objective" as const, label: "Learning Objectives", plural: "objectives", icon: Target, description: "Measurable learning outcomes" },
];

export default function TaxonomyPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const queryClient = useQueryClient();
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [newItemName, setNewItemName] = useState("");
  const [saving, setSaving] = useState(false);

  const defaultTaxonomy: TaxonomyData = { topics: [], concepts: [], chapters: [], objectives: [] };
  const { data = defaultTaxonomy, isLoading: loading } = useQuery({
    queryKey: ["course-taxonomy", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/taxonomy`);
      if (!res.ok) return defaultTaxonomy;
      return res.json() as Promise<TaxonomyData>;
    },
  });

  async function handleAdd(type: string) {
    if (!newItemName.trim()) return;
    setSaving(true);

    const res = await fetch(`/api/courses/${courseId}/taxonomy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type,
        name: newItemName.trim(),
        ...(type === "objective" && {
          code: newItemName.trim().slice(0, 8).toUpperCase().replace(/\s/g, ""),
          description: newItemName.trim(),
        }),
      }),
    });

    if (res.ok) {
      toast.success("Added successfully");
      setNewItemName("");
      setAddingTo(null);
      queryClient.invalidateQueries({ queryKey: ["course-taxonomy", courseId] });
    } else {
      const err = await res.json();
      toast.error(err.error || "Failed to add");
    }
    setSaving(false);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {sections.map((section) => {
        const items = data[section.plural as keyof TaxonomyData];
        const isAdding = addingTo === section.key;

        return (
          <Card key={section.key}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <section.icon className="h-4.5 w-4.5 text-muted-foreground" />
                  <CardTitle className="text-base font-medium">
                    {section.label}
                  </CardTitle>
                  <Badge variant="secondary" className="text-xs ml-1">
                    {items.length}
                  </Badge>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setAddingTo(isAdding ? null : section.key);
                    setNewItemName("");
                  }}
                >
                  {isAdding ? (
                    <X className="h-4 w-4" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <CardDescription className="text-xs">
                {section.description}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isAdding && (
                <div className="flex items-center gap-2 mb-3">
                  <Input
                    placeholder={`Add ${section.key}...`}
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleAdd(section.key);
                      if (e.key === "Escape") setAddingTo(null);
                    }}
                    autoFocus
                    className="h-9"
                  />
                  <Button
                    size="sm"
                    onClick={() => handleAdd(section.key)}
                    disabled={saving || !newItemName.trim()}
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Add"}
                  </Button>
                </div>
              )}
              {items.length === 0 && !isAdding ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No {section.plural} yet
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {items.map((item) => (
                    <Badge key={item.id} variant="outline" className="py-1 px-3">
                      {item.name || item.description || item.code}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
