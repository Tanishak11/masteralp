"use client";

import { useCallback, useState, useTransition } from "react";

interface PendingLink {
  id: string;
  mappingConfidence: number;
  createdAt: string;
  concept: { id: string; name: string };
  universalConcept: {
    id: string;
    name: string;
    description: string | null;
    siblingConcepts: Array<{
      name: string;
      courseTitle: string;
      courseCode: string;
    }>;
  };
}

interface Props {
  courseId: string;
  initialLinks: PendingLink[];
}

/**
 * Phase 15 — review-queue UI for borderline UniversalConceptLinks.
 *
 * Side-by-side concept ↔ universal-concept comparison with Confirm and
 * Reject buttons. Optimistically removes the row from the local list as
 * soon as the API responds 200, so the queue feels responsive. On
 * failure, surfaces an inline error and keeps the row.
 */
export function UniversalLinkReviewQueue({ courseId, initialLinks }: Props) {
  const [links, setLinks] = useState<PendingLink[]>(initialLinks);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const act = useCallback(
    async (linkId: string, action: "confirm" | "reject") => {
      setErrors((e) => {
        const { [linkId]: _omit, ...rest } = e;
        void _omit;
        return rest;
      });
      try {
        const res = await fetch(
          `/api/professor/courses/${courseId}/universal-links/${linkId}/${action}`,
          { method: "POST" },
        );
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            message?: string;
            error?: string;
          };
          throw new Error(body.message || body.error || `HTTP ${res.status}`);
        }
        startTransition(() => {
          setLinks((prev) => prev.filter((l) => l.id !== linkId));
        });
      } catch (err) {
        setErrors((e) => ({
          ...e,
          [linkId]: err instanceof Error ? err.message : String(err),
        }));
      }
    },
    [courseId],
  );

  if (links.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center">
        <p className="text-sm font-semibold mb-1">Queue empty</p>
        <p className="text-xs text-muted-foreground">
          The auto-linker has nothing borderline for this course right now.
          New course concepts that the linker can&rsquo;t auto-classify will
          appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {links.map((link) => (
        <div
          key={link.id}
          className="rounded-xl border border-border bg-card p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                This course&rsquo;s concept
              </p>
              <p className="text-sm font-semibold">{link.concept.name}</p>
            </div>
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                Proposed universal concept ·{" "}
                <span className="text-foreground font-medium tabular-nums">
                  {(link.mappingConfidence * 100).toFixed(1)}% match
                </span>
              </p>
              <p className="text-sm font-semibold">
                {link.universalConcept.name}
              </p>
              {link.universalConcept.description ? (
                <p className="text-xs text-muted-foreground">
                  {link.universalConcept.description}
                </p>
              ) : null}
              {link.universalConcept.siblingConcepts.length > 0 ? (
                <div className="text-xs text-muted-foreground">
                  Already linked from:{" "}
                  {link.universalConcept.siblingConcepts.map((s, i) => (
                    <span key={`${s.courseCode}-${s.name}`}>
                      <span className="text-foreground">{s.courseCode}</span>
                      <span> {s.name}</span>
                      {i <
                      link.universalConcept.siblingConcepts.length - 1
                        ? ", "
                        : ""}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          {errors[link.id] ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errors[link.id]}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => act(link.id, "reject")}
              disabled={pending}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-border bg-background hover:bg-muted/40 disabled:opacity-50 transition-colors"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => act(link.id, "confirm")}
              disabled={pending}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              Confirm
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
