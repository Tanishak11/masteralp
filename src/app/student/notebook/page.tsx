"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Check,
  Loader2,
  MessageCircle,
  PenLine,
  Pencil,
  Plus,
  Radio,
  Trash2,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * /student/notebook — Phase 19 P19/1 (read-only MVP).
 *
 * Lists the student's NotebookEntry rows grouped by course → week.
 * Source-attributed (lecture / session / chat / manual) with a
 * tap-through link when the source is addressable.
 *
 * P19 2/N: edit, delete, search, manual entry composer.
 * Plan §4.3 (long term): two modes — Course mode (this view) and
 * Session mode (single-note view).
 */

type SourceKind = "lecture" | "session" | "chat" | "manual";
type Source = { kind: SourceKind; refId: string };
type Author = "ATLAS" | "STUDENT";

type Entry = {
  id: string;
  lineMarkdown: string;
  source: Source;
  authoredBy: Author;
  studentEdited: boolean;
  createdAt: string;
  updatedAt: string;
};

type Week = { weekIndex: number; entries: Entry[] };

type Course = {
  courseId: string;
  courseTitle: string;
  weeks: Week[];
};

type NotebookResponse = { courses: Course[] };

type EnrolledCourse = {
  id: string;
  code: string;
  title: string;
  hasSyllabus: boolean;
  currentWeekNumber: number | null;
};

export default function NotebookPage() {
  const [data, setData] = useState<NotebookResponse | null>(null);
  const [error, setError] = useState(false);
  const [courses, setCourses] = useState<EnrolledCourse[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const [notebookRes, coursesRes] = await Promise.all([
          fetch("/api/student/notebook"),
          fetch("/api/student/courses"),
        ]);
        if (unmounted) return;
        if (!notebookRes.ok) {
          setError(true);
          return;
        }
        const json = (await notebookRes.json()) as NotebookResponse;
        if (unmounted) return;
        setData(json);
        if (coursesRes.ok) {
          const cj = (await coursesRes.json()) as
            | { courses: EnrolledCourse[] }
            | EnrolledCourse[];
          const list = Array.isArray(cj) ? cj : cj.courses ?? [];
          if (!unmounted) setCourses(list);
        }
      } catch {
        if (!unmounted) setError(true);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  function appendEntry(courseId: string, courseTitle: string, entry: Entry) {
    setData((cur) => {
      const courses = cur?.courses ?? [];
      let course = courses.find((c) => c.courseId === courseId);
      let nextCourses: Course[];
      if (!course) {
        course = {
          courseId,
          courseTitle,
          weeks: [{ weekIndex: 0, entries: [entry] }],
        };
        nextCourses = [...courses, course].sort((a, b) =>
          a.courseTitle.localeCompare(b.courseTitle),
        );
        return { courses: nextCourses };
      }
      // Insert into the course's latest week, or create a fresh week 0.
      const targetWeek = course.weeks[0] ?? { weekIndex: 0, entries: [] };
      const updatedWeek: Week = {
        ...targetWeek,
        entries: [entry, ...targetWeek.entries],
      };
      const updatedCourse: Course = {
        ...course,
        weeks: [updatedWeek, ...course.weeks.slice(1)],
      };
      return {
        courses: courses.map((c) =>
          c.courseId === courseId ? updatedCourse : c,
        ),
      };
    });
  }

  // Local mutators so the UI updates without re-fetching the whole list.
  function patchEntry(entryId: string, patch: Partial<Entry>) {
    setData((cur) => {
      if (!cur) return cur;
      return {
        courses: cur.courses.map((c) => ({
          ...c,
          weeks: c.weeks.map((w) => ({
            ...w,
            entries: w.entries.map((e) =>
              e.id === entryId ? { ...e, ...patch } : e,
            ),
          })),
        })),
      };
    });
  }

  function removeEntry(entryId: string) {
    setData((cur) => {
      if (!cur) return cur;
      return {
        courses: cur.courses
          .map((c) => ({
            ...c,
            weeks: c.weeks
              .map((w) => ({
                ...w,
                entries: w.entries.filter((e) => e.id !== entryId),
              }))
              .filter((w) => w.entries.length > 0),
          }))
          .filter((c) => c.weeks.length > 0),
      };
    });
  }

  if (error) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="text-sm text-ink-muted">
          Couldn't load your notebook. Try refreshing.
        </p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Opening your notebook…
        </div>
      </main>
    );
  }

  const totalEntries = data.courses.reduce(
    (sum, c) =>
      sum + c.weeks.reduce((n, w) => n + w.entries.length, 0),
    0,
  );

  const composerCourses: { id: string; title: string }[] =
    courses.length > 0
      ? courses.map((c) => ({ id: c.id, title: c.title }))
      : data.courses.map((c) => ({ id: c.courseId, title: c.courseTitle }));

  if (totalEntries === 0) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <header className="mb-8 flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
              Notebook
            </p>
            <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
              Empty for now.
            </h1>
          </div>
          {composerCourses.length > 0 ? (
            <NewLineButton onClick={() => setComposerOpen(true)} />
          ) : null}
        </header>
        {composerOpen && composerCourses.length > 0 ? (
          <ComposerCard
            courses={composerCourses}
            onClose={() => setComposerOpen(false)}
            onSaved={(courseId, courseTitle, entry) => {
              appendEntry(courseId, courseTitle, entry);
              setComposerOpen(false);
            }}
          />
        ) : (
          <p className="text-sm leading-relaxed text-ink-muted">
            Your Notebook fills up automatically as you wrap up lectures
            and sessions. Save a line from the post-lecture screen, or
            finish a session — Atlas distills it for you.
          </p>
        )}
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8 flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            Notebook
          </p>
          <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
            {totalEntries} line{totalEntries === 1 ? "" : "s"} kept.
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Distilled from your lectures, sessions, and chats — yours
            forever.
          </p>
        </div>
        {composerCourses.length > 0 ? (
          <NewLineButton onClick={() => setComposerOpen(true)} />
        ) : null}
      </header>

      {composerOpen && composerCourses.length > 0 ? (
        <ComposerCard
          courses={composerCourses}
          onClose={() => setComposerOpen(false)}
          onSaved={(courseId, courseTitle, entry) => {
            appendEntry(courseId, courseTitle, entry);
            setComposerOpen(false);
          }}
        />
      ) : null}

      <div className="space-y-10">
        {data.courses.map((c) => (
          <CourseSection
            key={c.courseId}
            course={c}
            onEntryPatch={patchEntry}
            onEntryRemove={removeEntry}
          />
        ))}
      </div>
    </main>
  );
}

function NewLineButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill",
        "bg-momentum px-4 py-2 text-xs font-bold text-white",
        "shadow-[var(--depth-1)]",
        "transition-all duration-150 ease-snap hover:bg-momentum-deep",
      )}
      data-testid="notebook-new-btn"
    >
      <Plus className="h-3.5 w-3.5" />
      New line
    </button>
  );
}

function ComposerCard({
  courses,
  onClose,
  onSaved,
}: {
  courses: { id: string; title: string }[];
  onClose: () => void;
  onSaved: (courseId: string, courseTitle: string, entry: Entry) => void;
}) {
  const [courseId, setCourseId] = useState<string>(courses[0]?.id ?? "");
  const [line, setLine] = useState("");
  const [saving, setSaving] = useState(false);
  const [errored, setErrored] = useState(false);

  async function commit() {
    const trimmed = line.trim();
    if (!courseId || trimmed.length < 2) return;
    setSaving(true);
    setErrored(false);
    try {
      const refId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? `manual-${crypto.randomUUID()}`
          : `manual-${Date.now()}`;
      const res = await fetch("/api/student/notebook-entry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          source: { kind: "manual", refId },
          lineMarkdown: trimmed,
          authoredBy: "STUDENT",
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { ok: boolean; entryId?: string };
      if (!j.ok || !j.entryId) throw new Error("save-failed");
      const courseTitle =
        courses.find((c) => c.id === courseId)?.title ?? "";
      const now = new Date().toISOString();
      onSaved(courseId, courseTitle, {
        id: j.entryId,
        lineMarkdown: trimmed,
        source: { kind: "manual", refId },
        authoredBy: "STUDENT",
        studentEdited: false,
        createdAt: now,
        updatedAt: now,
      });
    } catch {
      setErrored(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="mb-8 rounded-card border border-border bg-card px-5 py-5 sm:px-6 sm:py-6"
      data-testid="notebook-composer"
    >
      <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        New line
      </p>
      <div className="mb-3 flex items-center gap-2 text-xs">
        <label className="text-ink-muted" htmlFor="notebook-course">
          Course
        </label>
        <select
          id="notebook-course"
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          disabled={saving}
          className={cn(
            "rounded-md border border-border bg-transparent",
            "px-2 py-1 text-xs text-ink",
            "focus:border-ink/40 focus:outline-none",
          )}
        >
          {courses.map((c) => (
            <option key={c.id} value={c.id} className="bg-card">
              {c.title}
            </option>
          ))}
        </select>
      </div>
      <textarea
        value={line}
        onChange={(e) => setLine(e.target.value)}
        placeholder="One evergreen line you want to keep…"
        disabled={saving}
        rows={3}
        maxLength={800}
        className={cn(
          "w-full resize-none rounded-md border border-border bg-transparent",
          "px-3 py-2 text-sm leading-relaxed text-ink",
          "focus:border-ink/40 focus:outline-none",
          "disabled:opacity-60",
        )}
        data-testid="notebook-composer-textarea"
      />
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-[11px] text-ink-subtle">
          {errored
            ? "Couldn't save — try again."
            : "Authored by you. Atlas leaves these alone."}
        </span>
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className={cn(
              "rounded-pill px-3 py-1.5 text-xs font-semibold text-ink-muted",
              "hover:text-ink",
            )}
            data-testid="notebook-composer-cancel"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={commit}
            disabled={saving || !courseId || line.trim().length < 2}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill",
              "bg-momentum px-4 py-2 text-xs font-bold text-white",
              "shadow-[var(--depth-1)]",
              "transition-all duration-150 ease-snap hover:bg-momentum-deep",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )}
            data-testid="notebook-composer-save"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Save
          </button>
        </span>
      </div>
    </section>
  );
}

function CourseSection({
  course,
  onEntryPatch,
  onEntryRemove,
}: {
  course: Course;
  onEntryPatch: (id: string, patch: Partial<Entry>) => void;
  onEntryRemove: (id: string) => void;
}) {
  return (
    <section data-testid="notebook-course">
      <h2 className="mb-4 text-[var(--type-h3)] font-semibold tracking-tight text-ink">
        {course.courseTitle}
      </h2>
      <div className="space-y-6">
        {course.weeks.map((w) => (
          <WeekSection
            key={`${course.courseId}-${w.weekIndex}`}
            week={w}
            courseId={course.courseId}
            onEntryPatch={onEntryPatch}
            onEntryRemove={onEntryRemove}
          />
        ))}
      </div>
    </section>
  );
}

function WeekSection({
  week,
  courseId,
  onEntryPatch,
  onEntryRemove,
}: {
  week: Week;
  courseId: string;
  onEntryPatch: (id: string, patch: Partial<Entry>) => void;
  onEntryRemove: (id: string) => void;
}) {
  return (
    <div className="rounded-card border border-border bg-card px-5 py-5 sm:px-6 sm:py-6">
      <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Week {week.weekIndex}
      </p>
      <ul className="space-y-3">
        {week.entries.map((e) => (
          <EntryRow
            key={e.id}
            entry={e}
            courseId={courseId}
            onPatch={onEntryPatch}
            onRemove={onEntryRemove}
          />
        ))}
      </ul>
    </div>
  );
}

function EntryRow({
  entry,
  courseId,
  onPatch,
  onRemove,
}: {
  entry: Entry;
  courseId: string;
  onPatch: (id: string, patch: Partial<Entry>) => void;
  onRemove: (id: string) => void;
}) {
  const sourceHref = sourceLink(entry.source, courseId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.lineMarkdown);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function commitEdit() {
    const next = draft.trim();
    if (next.length < 2 || next === entry.lineMarkdown) {
      setEditing(false);
      setDraft(entry.lineMarkdown);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/student/notebook-entry/${entry.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lineMarkdown: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onPatch(entry.id, { lineMarkdown: next, studentEdited: true });
      setEditing(false);
    } catch {
      // leave the editor open so the student can retry
    } finally {
      setSaving(false);
    }
  }

  async function commitDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/student/notebook-entry/${entry.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onRemove(entry.id);
    } catch {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  return (
    <li
      className="group flex flex-col gap-1.5 border-l border-border pl-3"
      data-testid="notebook-entry"
    >
      {editing ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          maxLength={800}
          autoFocus
          className={cn(
            "w-full resize-none rounded-md border border-border bg-transparent",
            "px-3 py-2 text-sm leading-relaxed text-ink",
            "focus:border-ink/40 focus:outline-none",
            "disabled:opacity-60",
          )}
          disabled={saving}
          data-testid="notebook-entry-editor"
        />
      ) : (
        <p className="text-sm leading-relaxed text-ink">{entry.lineMarkdown}</p>
      )}

      <div className="flex items-center gap-2 text-[11px] text-ink-subtle">
        {sourceIcon(entry.source.kind)}
        {sourceHref ? (
          <Link
            href={sourceHref}
            className="font-medium text-ink-muted hover:text-ink"
          >
            {sourceLabel(entry.source.kind)}
          </Link>
        ) : (
          <span className="font-medium">
            {sourceLabel(entry.source.kind)}
          </span>
        )}
        <span>·</span>
        <span>{entry.authoredBy === "ATLAS" ? "Atlas" : "You"}</span>
        {entry.studentEdited ? (
          <>
            <span>·</span>
            <span>edited</span>
          </>
        ) : null}

        <span className="ml-auto flex items-center gap-1">
          {editing ? (
            <>
              <IconButton
                label="Save edit"
                onClick={commitEdit}
                disabled={saving || draft.trim().length < 2}
                testId="notebook-edit-save"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
              </IconButton>
              <IconButton
                label="Cancel edit"
                onClick={() => {
                  setEditing(false);
                  setDraft(entry.lineMarkdown);
                }}
                disabled={saving}
                testId="notebook-edit-cancel"
              >
                <X className="h-3.5 w-3.5" />
              </IconButton>
            </>
          ) : confirmDelete ? (
            <>
              <button
                type="button"
                onClick={commitDelete}
                disabled={deleting}
                className={cn(
                  "rounded-pill bg-rose-500/15 px-2 py-1",
                  "text-[11px] font-semibold text-rose-500 hover:bg-rose-500/25",
                  "disabled:cursor-wait disabled:opacity-60",
                )}
                data-testid="notebook-delete-confirm"
              >
                {deleting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  "Delete"
                )}
              </button>
              <IconButton
                label="Cancel delete"
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                testId="notebook-delete-cancel"
              >
                <X className="h-3.5 w-3.5" />
              </IconButton>
            </>
          ) : (
            <>
              <IconButton
                label="Edit line"
                onClick={() => setEditing(true)}
                testId="notebook-edit-btn"
              >
                <Pencil className="h-3.5 w-3.5" />
              </IconButton>
              <IconButton
                label="Delete line"
                onClick={() => setConfirmDelete(true)}
                testId="notebook-delete-btn"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </IconButton>
            </>
          )}
        </span>
      </div>
    </li>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  testId,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "inline-flex h-6 w-6 items-center justify-center rounded-md",
        "text-ink-muted hover:bg-ink/5 hover:text-ink",
        "disabled:cursor-wait disabled:opacity-60",
      )}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

function sourceIcon(kind: SourceKind) {
  if (kind === "lecture") return <Radio className="h-3 w-3 text-momentum" aria-hidden />;
  if (kind === "session") return <BookOpen className="h-3 w-3 text-momentum" aria-hidden />;
  if (kind === "chat") return <MessageCircle className="h-3 w-3 text-momentum" aria-hidden />;
  return <PenLine className="h-3 w-3 text-momentum" aria-hidden />;
}

function sourceLabel(kind: SourceKind): string {
  if (kind === "lecture") return "Lecture";
  if (kind === "session") return "Session";
  if (kind === "chat") return "Chat";
  return "Note";
}

function sourceLink(source: Source, courseId: string): string | null {
  if (source.kind === "lecture") {
    return `/student/lecture/${source.refId}/consolidation`;
  }
  if (source.kind === "session") {
    return `/student/courses/${courseId}/mastery-path/session/${source.refId}`;
  }
  return null;
}
