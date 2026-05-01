"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface CourseOption {
  id: string;
  label: string;
  concepts: Array<{ id: string; name: string }>;
}

interface Props {
  courses: CourseOption[];
}

/**
 * Phase 19 — picker for kicking off a peer session.
 *
 * Shared by the entry-page two-card layout. Lets the student pick a
 * (course, concept) and a kind, then POSTs to start. Redirects to
 * the session page.
 */
export function KindPicker({ courses }: Props) {
  const router = useRouter();
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [conceptId, setConceptId] = useState(
    courses[0]?.concepts[0]?.id ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const concepts = courses.find((c) => c.id === courseId)?.concepts ?? [];

  async function start(kind: "SYNTHETIC" | "REAL") {
    if (!courseId || !conceptId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/student/peer/sessions/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, courseId, conceptId }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { sessionId: string };
      router.push(`/student/peer/sessions/${data.sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  if (courses.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center text-xs text-muted-foreground">
        Enroll in a course first.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground">Course</span>
          <select
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              const first =
                courses.find((c) => c.id === e.target.value)?.concepts[0]?.id ?? "";
              setConceptId(first);
            }}
            disabled={busy}
            className="px-3 py-2 border border-border rounded-md bg-background"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground">Concept</span>
          <select
            value={conceptId}
            onChange={(e) => setConceptId(e.target.value)}
            disabled={busy || concepts.length === 0}
            className="px-3 py-2 border border-border rounded-md bg-background"
          >
            {concepts.length === 0 ? (
              <option value="">No concepts in this course</option>
            ) : (
              concepts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            )}
          </select>
        </label>
      </div>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
        <button
          type="button"
          onClick={() => start("SYNTHETIC")}
          disabled={busy || !courseId || !conceptId}
          className="rounded-xl border border-border bg-background hover:border-foreground/20 p-4 text-left disabled:opacity-50 transition-colors"
        >
          <p className="text-sm font-semibold">Practice with a synthetic peer</p>
          <p className="text-xs text-muted-foreground mt-1">
            A curious AI peer asks the questions you&rsquo;re too proud to
            ask. Available immediately.
          </p>
        </button>
        <button
          type="button"
          onClick={() => start("REAL")}
          disabled={busy || !courseId || !conceptId}
          className="rounded-xl border border-border bg-background hover:border-foreground/20 p-4 text-left disabled:opacity-50 transition-colors"
        >
          <p className="text-sm font-semibold">Find a study buddy</p>
          <p className="text-xs text-muted-foreground mt-1">
            Pair anonymously with another student in your course who&rsquo;s
            also waiting. 15-min teach-back.
          </p>
        </button>
      </div>
    </div>
  );
}
