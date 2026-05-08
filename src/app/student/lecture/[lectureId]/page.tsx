"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

import { LectureCompanion } from "@/components/lecture/LectureCompanion";

/**
 * /student/lecture/[lectureId] — Phase 18 P18/1.
 *
 * The during-lecture companion surface (Pillar 2 Act 2). Looks up the
 * SyllabusLesson via /api/student/lecture/[lectureId] (which also
 * verifies the student is enrolled), then hands off to
 * LectureCompanion for the tap UI.
 */

type Lesson = {
  id: string;
  title: string;
  kind: string;
  scheduledAt: string | null;
  courseId: string;
  courseTitle: string;
};

type LessonResponse =
  | { ok: false }
  | { ok: true; lesson: Lesson };

export default function LecturePage({
  params,
}: {
  params: Promise<{ lectureId: string }>;
}) {
  const { lectureId } = use(params);
  const [data, setData] = useState<LessonResponse | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(`/api/student/lecture/${lectureId}`);
        if (unmounted) return;
        if (!res.ok) {
          setData({ ok: false });
          return;
        }
        const json = (await res.json()) as LessonResponse;
        if (unmounted) return;
        setData(json);
      } catch {
        if (!unmounted) setData({ ok: false });
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [lectureId]);

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Tuning in…
        </div>
      </main>
    );
  }

  if (!data.ok) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-start px-5 py-10 sm:px-6">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Lecture
        </p>
        <h1 className="mb-3 text-[var(--type-h2)] font-semibold leading-tight text-ink">
          We can't open this lecture.
        </h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          Either the lecture isn't on your syllabus or you aren't
          enrolled in the course. Check{" "}
          <Link
            href="/student/today"
            className="font-semibold text-ink underline"
          >
            Today
          </Link>{" "}
          for what's actually next.
        </p>
      </main>
    );
  }

  return <LectureCompanion lesson={data.lesson} />;
}
