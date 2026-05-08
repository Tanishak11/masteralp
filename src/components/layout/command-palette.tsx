"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  BookOpen,
  ClipboardList,
  Users,
  Search,
  Loader2,
  Home,
  Mountain,
  GraduationCap,
  Sparkles,
  Inbox,
  Brain,
  Award,
  Store,
  Settings,
  HelpCircle,
  MessageSquare,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 1 — command palette polished per master-plan §22.4.
 *
 * Three result strands surface together:
 *   1. **Quick actions** (always available): Go Home, Go Path, Go Tutor,
 *      Open Memory, Show my mountain, Ask the tutor: …, Start a session,
 *      Settings, Help.
 *   2. **Recent actions** (last 5 jumps stored in localStorage), shown
 *      when the query is empty.
 *   3. **Server search results** from `/api/search?q=…` — courses,
 *      assessments, students. Debounced 200ms.
 *
 * Arrow up/down + Enter navigates the merged list; Cmd+Enter on the
 * "Ask the tutor: …" item routes to `/student/courses` so the student
 * can pick which course to ask in.
 */

interface SearchResult {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

type Action = {
  id: string;
  type: "action";
  title: string;
  subtitle?: string;
  href: string;
  icon: LucideIcon;
  /** Tags help filter when the user starts typing. */
  keywords?: string[];
};

const QUICK_ACTIONS: Action[] = [
  { id: "act:home",        type: "action", title: "Go Home",                       subtitle: "Today's mission", icon: Home,         href: "/student/dashboard",   keywords: ["dashboard", "today"] },
  { id: "act:path",        type: "action", title: "Show my mountain",              subtitle: "Path · concept map", icon: Mountain,    href: "/student/mastery-path", keywords: ["path", "mountain", "concepts"] },
  { id: "act:tutor",       type: "action", title: "Open the tutor",                subtitle: "Ask Atlas anything", icon: GraduationCap, href: "/student/courses",   keywords: ["help", "ask", "explain"] },
  { id: "act:skills",      type: "action", title: "Skills constellation",          subtitle: "Cross-course mastery", icon: Sparkles, href: "/student/skills" },
  { id: "act:inbox",       type: "action", title: "Open Inbox",                    subtitle: "Atlas Pings + reminders", icon: Inbox, href: "/student/inbox" },
  { id: "act:memory",      type: "action", title: "What does Atlas know about me?", subtitle: "Open Memory", icon: Brain, href: "/student/memory", keywords: ["memory", "facts", "preferences"] },
  { id: "act:credentials", type: "action", title: "My credentials",                subtitle: "Earned badges + portfolio", icon: Award, href: "/student/credentials" },
  { id: "act:peer",        type: "action", title: "Find a study buddy",            subtitle: "Synthetic + real peer", icon: MessageSquare, href: "/student/peer", keywords: ["peer", "study", "chat"] },
  { id: "act:marketplace", type: "action", title: "Browse the Marketplace",        subtitle: "Question banks + concept graphs", icon: Store, href: "/marketplace" },
  { id: "act:settings",    type: "action", title: "Open Settings",                 subtitle: "Account · privacy · theme", icon: Settings, href: "/student/settings" },
  { id: "act:help",        type: "action", title: "Get help",                      subtitle: "Docs + support", icon: HelpCircle, href: "/student/settings#help" },
];

const TYPE_ICONS: Record<string, LucideIcon> = {
  course: BookOpen,
  assessment: ClipboardList,
  student: Users,
};

const RECENT_KEY = "atlas:cmdk:recent";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recent, setRecent] = useState<Action[]>([]);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // Hydrate recent actions from localStorage when opened.
  useEffect(() => {
    if (!open) return;
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      if (!raw) return setRecent([]);
      const ids = JSON.parse(raw) as string[];
      setRecent(ids.map((id) => QUICK_ACTIONS.find((a) => a.id === id)).filter((a): a is Action => Boolean(a)));
    } catch {
      setRecent([]);
    }
  }, [open]);

  const search = useCallback(async (q: string) => {
    if (q.length < 2) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = await res.json();
        setResults(data.results ?? []);
      }
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(query), 200);
    return () => clearTimeout(debounceRef.current);
  }, [query, search]);

  // Filter quick actions when the user starts typing.
  const matchingActions = useMemo(() => {
    if (query.trim().length === 0) return [];
    const q = query.toLowerCase();
    return QUICK_ACTIONS.filter((a) => {
      if (a.title.toLowerCase().includes(q)) return true;
      if (a.subtitle?.toLowerCase().includes(q)) return true;
      return a.keywords?.some((k) => k.includes(q));
    }).slice(0, 6);
  }, [query]);

  // Inline "Ask the tutor: <q>" affordance when the query looks like a question.
  const askAction: Action | null = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed.length < 4) return null;
    return {
      id: "act:ask-tutor",
      type: "action",
      title: `Ask the tutor: "${trimmed}"`,
      subtitle: "Pick a course on the next screen",
      icon: GraduationCap,
      href: `/student/courses?ask=${encodeURIComponent(trimmed)}`,
    };
  }, [query]);

  // Merge order:
  //   1. ask-the-tutor (when query looks like a question)
  //   2. matching quick actions (when query non-empty)
  //   3. recent actions (when query empty)
  //   4. server search results
  const merged: Array<{ kind: "action"; action: Action } | { kind: "result"; result: SearchResult }> = useMemo(() => {
    const out: Array<{ kind: "action"; action: Action } | { kind: "result"; result: SearchResult }> = [];
    if (askAction) out.push({ kind: "action", action: askAction });
    if (query.trim().length === 0) {
      for (const a of recent) out.push({ kind: "action", action: a });
    } else {
      for (const a of matchingActions) {
        if (a.id === "act:ask-tutor") continue;
        out.push({ kind: "action", action: a });
      }
    }
    for (const r of results) out.push({ kind: "result", result: r });
    return out;
  }, [askAction, recent, matchingActions, query, results]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [merged.length]);

  function pushRecent(actionId: string) {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      const ids = raw ? (JSON.parse(raw) as string[]) : [];
      const next = [actionId, ...ids.filter((i) => i !== actionId)].slice(0, 5);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch { /* ignore */ }
  }

  function handleSelect(entry: (typeof merged)[number]) {
    setOpen(false);
    setQuery("");
    setResults([]);
    if (entry.kind === "action") {
      pushRecent(entry.action.id);
      router.push(entry.action.href);
    } else {
      router.push(entry.result.href);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, Math.max(0, merged.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter" && merged[selectedIndex]) {
      handleSelect(merged[selectedIndex]);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          setQuery("");
          setResults([]);
        }
      }}
    >
      <DialogContent className="sm:max-w-xl p-0 gap-0 overflow-hidden border border-border shadow-depth-floating rounded-sheet">
        <div className="flex items-center border-b border-border px-4 py-1 gap-2">
          <Search className="h-4 w-4 text-ink-muted shrink-0" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to anything · ask the tutor · search…"
            className="border-0 shadow-none focus-visible:ring-0 h-12 text-sm bg-transparent"
            autoFocus
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-ink-muted shrink-0" />}
        </div>

        {merged.length > 0 ? (
          <div className="max-h-[420px] overflow-y-auto py-1">
            {/* Section header for recents (when query empty) */}
            {query.trim().length === 0 && recent.length > 0 && (
              <SectionLabel>Recent</SectionLabel>
            )}
            {/* Section header for quick actions (when query non-empty) */}
            {query.trim().length > 0 && matchingActions.length > 0 && (
              <SectionLabel>Quick actions</SectionLabel>
            )}
            {/* Combined list */}
            {merged.map((entry, i) => {
              if (entry.kind === "action") {
                const Icon = entry.action.icon;
                return (
                  <button
                    key={entry.action.id}
                    onClick={() => handleSelect(entry)}
                    className={cn(
                      "flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm transition-colors ease-snap",
                      i === selectedIndex ? "bg-progress-soft text-progress-deep" : "hover:bg-muted/50",
                    )}
                  >
                    <Icon className="h-4 w-4 text-ink-muted shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{entry.action.title}</p>
                      {entry.action.subtitle && (
                        <p className="text-xs text-ink-muted truncate">{entry.action.subtitle}</p>
                      )}
                    </div>
                    <span className="text-[10px] uppercase tracking-widest font-bold text-ink-subtle shrink-0">
                      Action
                    </span>
                  </button>
                );
              }
              const Icon = TYPE_ICONS[entry.result.type] ?? BookOpen;
              return (
                <button
                  key={`${entry.result.type}-${entry.result.id}`}
                  onClick={() => handleSelect(entry)}
                  className={cn(
                    "flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm transition-colors ease-snap",
                    i === selectedIndex
                      ? "bg-thinking-soft text-thinking"
                      : "hover:bg-muted/50",
                  )}
                >
                  <Icon className="h-4 w-4 text-ink-muted shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{entry.result.title}</p>
                    <p className="text-xs text-ink-muted truncate">{entry.result.subtitle}</p>
                  </div>
                  <span className="text-[10px] uppercase tracking-widest font-bold text-ink-subtle shrink-0">
                    {entry.result.type}
                  </span>
                </button>
              );
            })}
          </div>
        ) : query.length >= 2 && !loading ? (
          <div className="py-8 px-6 text-center">
            <p className="text-sm text-ink-muted">No matching surface or record.</p>
          </div>
        ) : query.length === 0 ? (
          <div className="py-3">
            <SectionLabel>Quick actions</SectionLabel>
            {QUICK_ACTIONS.slice(0, 8).map((a, i) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.id}
                  onClick={() => handleSelect({ kind: "action", action: a })}
                  className={cn(
                    "flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm transition-colors ease-snap",
                    i === selectedIndex ? "bg-progress-soft text-progress-deep" : "hover:bg-muted/50",
                  )}
                >
                  <Icon className="h-4 w-4 text-ink-muted shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{a.title}</p>
                    {a.subtitle && (
                      <p className="text-xs text-ink-muted truncate">{a.subtitle}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="border-t border-border bg-muted/30 px-3 py-1.5 text-[10px] uppercase tracking-widest text-ink-subtle font-bold flex items-center gap-3">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span className="ml-auto"><kbd className="px-1 py-0.5 rounded bg-card text-ink-muted border border-border">⌘K</kbd> toggle</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-4 pt-2 pb-1 text-[10px] uppercase tracking-widest font-bold text-ink-subtle">
      {children}
    </p>
  );
}
