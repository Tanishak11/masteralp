"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useHaptic } from "@/hooks/use-haptic";

/**
 * AskSummoner — plan §3 Part 5/6 + §8.6 single-keystroke principle.
 *
 * Floating bottom-right pill labeled "Ask". Available on every Path
 * surface (and later, every student-facing course screen except
 * mid-session).
 *
 * Tap → opens a cmdk command palette with:
 *   - 6 Tutor verb chips (Explain · I'm lost · Quiz me · HW · Cram · Guide)
 *   - Free-text input (auto-routes to a Tutor in P5e)
 *   - "Talk it out with a peer" → Synthetic Peer
 *
 * Keyboard: ⌘K / Ctrl+K opens the palette anywhere on the page.
 *
 * For P6 MVP, every selection routes to AtlasChat with a preset
 * message — same backend as the inline AtlasBar (§5). No duplicate
 * chat surface; this is just a faster entry point.
 */

const TUTOR_OPTIONS: { label: string; preset: string; value: string }[] = [
  { value: "explain", label: "Explain this", preset: "Explain this concept like I'm new to it." },
  { value: "lost", label: "I'm lost", preset: "I'm lost — can you help me find a way in?" },
  { value: "quiz", label: "Quiz me", preset: "Quiz me on what we just covered." },
  { value: "homework", label: "Help with homework", preset: "Walk me through this homework problem." },
  { value: "cram", label: "Cram for the next exam", preset: "Help me cram for the next exam." },
  { value: "guide", label: "Build a study guide", preset: "Build me a study guide for this material." },
];

export function AskSummoner({ courseId }: { courseId: string }) {
  const router = useRouter();
  const haptic = useHaptic();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");

  // ⌘K / Ctrl+K toggle, plus Esc handled by cmdk natively.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function pick(preset: string) {
    haptic("tap");
    setOpen(false);
    setDraft("");
    // Route to the tutor surface with the preset pre-filled in the URL.
    // The /tutor route consumes ?q=... as the initial question.
    const params = new URLSearchParams({ q: preset });
    router.push(
      `/student/courses/${courseId}/mastery-path/tutor?${params.toString()}`,
    );
  }

  function pickFreeText() {
    const text = draft.trim();
    if (!text) return;
    pick(text);
  }

  function pickPeer() {
    haptic("tap");
    setOpen(false);
    router.push(`/student/peer/synthetic?courseId=${courseId}`);
  }

  return (
    <>
      {/* Floating pill — bottom-right on every Path screen. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Meta+K Control+K"
        aria-label="Ask Atlas"
        className="
          fixed bottom-5 right-5 z-30
          inline-flex items-center gap-2 rounded-full
          bg-[var(--accent-momentum,#FF9600)] px-5 py-2.5
          text-sm font-semibold text-stone-900
          shadow-[var(--shadow-depth-3)]
          backdrop-blur-sm
          transition-transform duration-150 ease-[var(--motion-snap)]
          hover:translate-y-[-1px] active:translate-y-[1px]
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
        "
      >
        Ask
        <span
          aria-hidden="true"
          className="rounded-full bg-stone-900/15 px-1.5 py-0.5 text-[10px] font-medium tracking-tight"
        >
          ⌘K
        </span>
      </button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Ask Atlas"
        description="Pick a tutor, ask freely, or talk it out with a peer"
      >
        <CommandInput
          placeholder="Ask anything…"
          value={draft}
          onValueChange={setDraft}
        />
        <CommandList>
          <CommandEmpty>No matching action.</CommandEmpty>

          {draft.trim().length > 0 ? (
            <CommandGroup heading="Free input">
              <CommandItem
                value={`free-${draft}`}
                onSelect={pickFreeText}
              >
                Ask: <span className="ml-1 italic">{draft}</span>
              </CommandItem>
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Tutor modes">
            {TUTOR_OPTIONS.map((opt) => (
              <CommandItem
                key={opt.value}
                value={opt.value}
                onSelect={() => pick(opt.preset)}
              >
                {opt.label}
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="Peer">
            <CommandItem value="peer" onSelect={pickPeer}>
              Talk it out with a peer
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
