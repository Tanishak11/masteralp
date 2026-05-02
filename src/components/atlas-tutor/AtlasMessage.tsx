import type { TutorCitation } from "@/lib/services/concept-tutor";

/**
 * AtlasMessage — one row in the Atlas chat.
 *
 * iMessage-grade typography (plan §3 visual treatment):
 * - Atlas messages: left-aligned, slightly indented, no avatar.
 * - Student messages: right-aligned, momentum-accent fill, white text.
 * - Citations: small grey chips at the end of an assistant turn.
 *
 * Server component (presentational). Citations link to the
 * CitationSheet via the existing tutor citation primitive — for P5
 * MVP we render them as inline read-only chips since the askTutor
 * pipeline returns `TutorCitation` ({ topic, snippet }) shaped, not
 * the chunk-id-aware shape the existing CitationChip expects. The
 * full chunk-aware citation chip + sheet wiring lands in P5e once
 * the chat is migrated to the streaming retrieval pipeline.
 */
export function AtlasMessage({
  role,
  content,
  citations,
}: {
  role: "user" | "assistant";
  content: string;
  citations?: TutorCitation[];
}) {
  const isUser = role === "user";

  if (isUser) {
    return (
      <div className="flex justify-end">
        <p
          className="
            max-w-[80%] whitespace-pre-wrap rounded-2xl
            bg-[var(--accent-momentum,#FF9600)] px-4 py-2.5
            text-sm leading-relaxed text-stone-900
          "
        >
          {content}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 pl-2">
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
        {content}
      </p>
      {citations && citations.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {citations.map((c, i) => (
            <span
              key={`${c.topic}-${i}`}
              title={c.snippet}
              className="
                inline-flex max-w-[220px] items-center gap-1 rounded-full
                border border-border/70 bg-muted/40 px-2 py-0.5
                text-[11px] text-muted-foreground
              "
            >
              <span aria-hidden="true">📎</span>
              <span className="truncate">{c.topic}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
