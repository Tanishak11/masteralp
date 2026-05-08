import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { cn } from "@/lib/utils";

/**
 * UX Wave 5 — synthetic-peer hero card on /student/peer.
 *
 * Mascot-as-synthetic-peer with an explicit "ask the embarrassing
 * questions" voice. Right-aligned CTA card complements the KindPicker
 * below.
 */

type Props = {
  href?: string;
  className?: string;
};

export function SyntheticPeerIntroCard({ href = "#synthetic", className }: Props) {
  return (
    <article
      className={cn(
        "rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-5",
        className,
      )}
      style={{
        background:
          "linear-gradient(135deg, var(--accent-thinking-soft) 0%, var(--surface-elevated) 60%)",
      }}
    >
      <AtlasMascot pose="thinking" size={88} accessory="magnifier" animate />
      <div className="flex-1 min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-thinking">
          Synthetic peer
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-ink-strong">
          Ask the embarrassing question
        </h2>
        <p className="mt-1 text-sm text-ink leading-relaxed">
          Atlas's synthetic-peer agent plays a curious classmate — short
          turns, naive-sounding questions, never lectures. Best for the
          confusion you'd rather not raise in office hours.
        </p>
        <Link
          href={href}
          className="mt-3 inline-flex items-center gap-1 text-[12px] font-bold text-thinking hover:text-thinking/80"
        >
          <Sparkles className="h-3 w-3" />
          Practice with a synthetic peer
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </article>
  );
}
