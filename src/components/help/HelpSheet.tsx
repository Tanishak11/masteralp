"use client";

import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { HELP_TOPICS, KEYBOARD_SHORTCUTS } from "@/lib/help/docs-content";
import { Search, ArrowUpRight, Keyboard, MessageCircle, Bug } from "lucide-react";
import Link from "next/link";

/**
 * UX Wave 6 — Help sheet (V1: docs corpus).
 *
 * Three tabs: Ask Atlas (search docs corpus), Topics (FAQ list),
 * Shortcuts (keyboard cheat sheet). The "Ask Atlas" search is a
 * client-side title+body match — V1; W8 will swap in a real
 * agent-graded retrieval pass.
 */
export function HelpSheet({
  open,
  onOpenChange,
  onReportBug,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReportBug?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"ask" | "topics" | "shortcuts">("ask");

  const results = HELP_TOPICS.filter((t) => {
    if (!query.trim()) return tab === "topics";
    const q = query.toLowerCase();
    return t.title.toLowerCase().includes(q) || t.body.toLowerCase().includes(q);
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col">
        <SheetHeader className="px-6 py-5 border-b border-border bg-surface-warm/40">
          <div className="flex items-center gap-3">
            <AtlasMascot pose="thinking" size={48} animate />
            <div>
              <SheetTitle className="text-lg">How can I help?</SheetTitle>
              <SheetDescription className="text-xs">
                Search the docs, browse topics, or peek at keyboard shortcuts.
              </SheetDescription>
            </div>
          </div>
          <div className="mt-4 flex gap-1 rounded-pill bg-surface-canvas border border-border p-1 text-xs font-semibold">
            <TabButton active={tab === "ask"} onClick={() => setTab("ask")}>
              <MessageCircle className="h-3.5 w-3.5" /> Ask
            </TabButton>
            <TabButton active={tab === "topics"} onClick={() => setTab("topics")}>
              Topics
            </TabButton>
            <TabButton active={tab === "shortcuts"} onClick={() => setTab("shortcuts")}>
              <Keyboard className="h-3.5 w-3.5" /> Shortcuts
            </TabButton>
          </div>
        </SheetHeader>

        <div className="flex-1 px-6 py-5 overflow-y-auto">
          {tab === "ask" && (
            <>
              <label className="relative block">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ask Atlas about Atlas…"
                  className="w-full rounded-pill bg-surface-canvas border border-border pl-10 pr-4 py-2.5 text-sm placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-momentum"
                />
              </label>
              <div className="mt-4 space-y-3">
                {(query.trim() ? results : HELP_TOPICS.slice(0, 4)).map((t) => (
                  <TopicCard key={t.id} topic={t} />
                ))}
                {query.trim() && results.length === 0 && (
                  <p className="text-sm text-ink-muted">
                    No matches. Try simpler words, or browse Topics.
                  </p>
                )}
              </div>
            </>
          )}
          {tab === "topics" && (
            <div className="space-y-3">
              {HELP_TOPICS.map((t) => (
                <TopicCard key={t.id} topic={t} />
              ))}
            </div>
          )}
          {tab === "shortcuts" && (
            <div className="space-y-2">
              {KEYBOARD_SHORTCUTS.map((s) => (
                <div
                  key={s.combo}
                  className="flex items-center justify-between rounded-tile border border-border px-3 py-2.5 bg-surface-canvas"
                >
                  <span className="text-sm">{s.description}</span>
                  <kbd className="rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-[11px] font-mono font-semibold text-ink">
                    {s.combo}
                  </kbd>
                </div>
              ))}
            </div>
          )}
        </div>

        {onReportBug && (
          <div className="border-t border-border bg-surface-warm/40 px-6 py-4">
            <button
              type="button"
              onClick={onReportBug}
              className="w-full inline-flex items-center justify-center gap-2 rounded-pill border border-border bg-background/95 px-4 py-2.5 text-sm font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <Bug className="h-4 w-4" />
              Report a bug
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-pill px-3 py-1.5 transition-colors ${
        active
          ? "bg-progress text-white shadow-depth-1"
          : "text-ink-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function TopicCard({ topic }: { topic: (typeof HELP_TOPICS)[number] }) {
  return (
    <article className="rounded-pebble border border-border bg-surface-elevated p-4">
      <h3 className="text-sm font-semibold text-ink-strong">{topic.title}</h3>
      <p className="mt-1.5 text-sm text-ink leading-relaxed">{topic.body}</p>
      {topic.cta && (
        <Link
          href={topic.cta.href}
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-momentum-deep hover:underline"
        >
          {topic.cta.label} <ArrowUpRight className="h-3 w-3" />
        </Link>
      )}
    </article>
  );
}
