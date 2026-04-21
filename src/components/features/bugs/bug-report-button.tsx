"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Bug, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const MIN_TITLE = 4;
const MIN_DESC = 10;

export function BugReportButton({ className }: { className?: string }) {
  const { status } = useSession();
  const pathname = usePathname();

  // Hydration guard: render nothing on SSR + first client paint, then mount.
  // Avoids mismatches from `useSession()` transitioning loading → authenticated.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [includeContext, setIncludeContext] = useState(true);

  if (!mounted) return null;
  // Only show for signed-in users — there's no anon bug-filing path yet.
  if (status !== "authenticated") return null;

  const canSubmit =
    !loading && title.trim().length >= MIN_TITLE && description.trim().length >= MIN_DESC;

  function reset() {
    setTitle("");
    setDescription("");
    setIncludeContext(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;

    setLoading(true);
    try {
      const payload: Record<string, string> = {
        title: title.trim(),
        description: description.trim(),
      };

      if (includeContext && typeof window !== "undefined") {
        payload.pageUrl = window.location.href;
        payload.userAgent = window.navigator.userAgent;
        if (pathname) payload.route = pathname;
      }

      const res = await fetch("/api/bugs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.status === 429) {
        toast.error("Too many bug reports — try again in an hour");
        return;
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error ?? "Failed");
      }

      toast.success("Thanks! We got your bug report.");
      setOpen(false);
      reset();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send bug report");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        aria-label="Report a bug"
        className={cn(
          "fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-full border border-border bg-background/95 px-4 py-2 text-xs font-medium shadow-md backdrop-blur-sm transition-colors hover:bg-accent hover:text-accent-foreground",
          className,
        )}
      >
        <Bug className="h-3.5 w-3.5" />
        Report a bug
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Report a bug</DialogTitle>
          <DialogDescription>
            Tell us what went wrong. We&apos;ll look into it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="bug-title">Title</Label>
            <Input
              id="bug-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short summary, e.g. &quot;Quiz crash on submit&quot;"
              maxLength={200}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="bug-description">What happened?</Label>
            <Textarea
              id="bug-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Steps to reproduce, what you expected, what actually happened. Paste any error text here."
              rows={6}
              className="font-mono text-xs"
              maxLength={10_000}
              required
            />
          </div>

          <label className="flex items-start gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Include page URL and browser info (helps us debug faster)
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
