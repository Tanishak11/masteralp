"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Trash2, Users, Sparkles, KeyRound, UserPlus } from "lucide-react";
import { toast } from "sonner";

type Group = {
  id: string;
  name: string;
  joinCode: string | null;
  memberCount: number;
  members: { id: string; name: string; email: string }[];
};

type Student = { id: string; name: string; email: string };

export function GroupsManager({
  courseId,
  assignmentId,
  mode,
  groupCreationMode,
  initialGroups,
  enrolledStudents,
}: {
  courseId: string;
  assignmentId: string;
  mode: "GROUP" | "INDIVIDUAL";
  groupCreationMode:
    | "PROFESSOR_CREATED"
    | "SELF_ASSIGN"
    | "AUTO_GENERATED"
    | null;
  initialGroups: Group[];
  enrolledStudents: Student[];
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(
    new Set()
  );

  const apiBase = `/api/professor/courses/${courseId}/assignments/${assignmentId}/groups`;

  if (mode === "INDIVIDUAL") {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <Users className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
          <p className="text-sm">
            This is an individual assignment — no groups.
          </p>
        </CardContent>
      </Card>
    );
  }

  const memberSet = new Set(
    initialGroups.flatMap((g) => g.members.map((m) => m.id))
  );
  const ungroupedStudents = enrolledStudents.filter((s) => !memberSet.has(s.id));

  async function handleCreate() {
    if (!newGroupName.trim()) {
      toast.error("Group name is required");
      return;
    }
    if (selectedStudents.size === 0) {
      toast.error("Pick at least one student");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newGroupName.trim(),
          studentIds: Array.from(selectedStudents),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      toast.success("Group created");
      setNewGroupName("");
      setSelectedStudents(new Set());
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setCreating(false);
    }
  }

  async function handleAutoGenerate() {
    if (
      !confirm(
        `Auto-generate groups from the ${ungroupedStudents.length} ungrouped students?`
      )
    )
      return;
    try {
      const res = await fetch(`${apiBase}?action=auto-generate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      toast.success(`Created ${data.created.length} groups`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function handleDelete(groupId: string) {
    if (!confirm("Delete this group? Members will be unassigned.")) return;
    try {
      const res = await fetch(`${apiBase}/${groupId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed");
      }
      toast.success("Group deleted");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function handleAddMember(groupId: string, studentId: string) {
    if (!studentId) return;
    try {
      const res = await fetch(`${apiBase}/${groupId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed");
      }
      toast.success("Student added to group");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  function toggleStudent(id: string) {
    const next = new Set(selectedStudents);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedStudents(next);
  }

  return (
    <div className="space-y-6">
      {groupCreationMode === "AUTO_GENERATED" && (
        <Card>
          <CardContent className="flex items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">Auto-generate groups</p>
              <p className="text-xs text-muted-foreground">
                Splits the {ungroupedStudents.length} ungrouped students into
                groups using the configured max size.
              </p>
            </div>
            <Button
              onClick={handleAutoGenerate}
              disabled={ungroupedStudents.length === 0}
            >
              <Sparkles className="h-4 w-4" />
              Generate
            </Button>
          </CardContent>
        </Card>
      )}

      {groupCreationMode === "PROFESSOR_CREATED" && (
        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Add a group</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="group-name">Group name</Label>
              <Input
                id="group-name"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Group 1"
                maxLength={80}
              />
            </div>
            <div className="space-y-1.5">
              <Label>
                Members{" "}
                <span className="text-xs text-muted-foreground font-normal">
                  ({selectedStudents.size} selected, {ungroupedStudents.length}{" "}
                  ungrouped)
                </span>
              </Label>
              <div className="max-h-64 overflow-y-auto rounded-md border">
                {ungroupedStudents.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">
                    Every enrolled student is already in a group.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {ungroupedStudents.map((s) => (
                      <li key={s.id} className="px-3 py-2">
                        <label className="flex items-center gap-3 cursor-pointer">
                          <Checkbox
                            checked={selectedStudents.has(s.id)}
                            onCheckedChange={() => toggleStudent(s.id)}
                          />
                          <span className="text-sm">{s.name}</span>
                          <span className="ml-auto text-xs text-muted-foreground">
                            {s.email}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={handleCreate} disabled={creating}>
                {creating ? "Creating..." : "Create group"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {initialGroups.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center">
              <Users className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
              <p className="text-sm">No groups yet.</p>
            </CardContent>
          </Card>
        ) : (
          initialGroups.map((g) => (
            <Card key={g.id}>
              <CardContent className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold">{g.name}</h3>
                      <Badge variant="outline" className="text-[10px]">
                        {g.memberCount} member{g.memberCount === 1 ? "" : "s"}
                      </Badge>
                      {g.joinCode && (
                        <Badge
                          variant="outline"
                          className="gap-1 font-mono text-[11px]"
                        >
                          <KeyRound className="h-3 w-3" />
                          {g.joinCode}
                        </Badge>
                      )}
                    </div>
                    {g.members.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {g.members.map((m) => (
                          <Badge
                            key={m.id}
                            variant="secondary"
                            className="font-normal"
                          >
                            {m.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {ungroupedStudents.length > 0 && (
                      <div className="mt-3 flex items-center gap-2">
                        <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
                        <select
                          aria-label={`Add a student to ${g.name}`}
                          className="text-xs border rounded-md px-2 py-1 bg-background"
                          value=""
                          onChange={(e) => {
                            const studentId = e.target.value;
                            e.target.value = "";
                            void handleAddMember(g.id, studentId);
                          }}
                        >
                          <option value="">Add a student…</option>
                          {ungroupedStudents.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.email})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(g.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
