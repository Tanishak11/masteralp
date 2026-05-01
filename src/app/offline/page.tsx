"use client";

import { RefreshCw, BookOpen, PenLine, FileCheck2, WifiOff } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 6 — Offline shell.
 *
 * Pre-cached by the service worker so navigation requests resolve
 * here when offline. Mascot in `lost` pose; soft action list of
 * what the user can still do; retry button for connectivity recovery.
 */
export default function OfflinePage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-canvas px-4 py-6">
      <div className="w-full max-w-xl">
        <div className="rounded-pebble border border-border bg-surface-elevated p-8 text-center space-y-5 shadow-depth-2">
          <div className="flex justify-center">
            <AtlasMascot pose="lost" size={140} animate />
          </div>

          <p className="inline-flex items-center gap-2 rounded-pill border border-border bg-surface-canvas px-3 py-1.5 text-xs font-semibold text-ink-muted">
            <WifiOff className="h-3.5 w-3.5" /> You&apos;re offline
          </p>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink-strong">
              Atlas is here when you&apos;re back.
            </h1>
            <p className="text-sm text-ink max-w-sm mx-auto leading-relaxed">
              Your last mission is safe. The next one loads the moment your
              connection returns.
            </p>
          </div>

          <div className="rounded-tile border border-border bg-surface-canvas p-5 text-left space-y-3">
            <p className="text-sm font-semibold text-ink-strong">What you can do</p>
            <ActionRow icon={BookOpen}>Review downloaded materials</ActionRow>
            <ActionRow icon={FileCheck2}>Practice with offline quizzes</ActionRow>
            <ActionRow icon={PenLine}>Write notes and bookmarks</ActionRow>
            <p className="text-xs text-ink-muted italic pt-2 border-t border-border">
              I&apos;ll sync your progress when you&apos;re back online.
            </p>
          </div>

          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 w-full h-11 rounded-pill bg-progress text-white font-semibold shadow-depth-2 hover:opacity-90 transition-opacity"
          >
            <RefreshCw className="h-4 w-4" />
            Retry connection
          </button>
        </div>
      </div>
    </div>
  );
}

function ActionRow({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 text-sm text-ink">
      <span className="h-7 w-7 rounded-tile bg-progress-soft flex items-center justify-center shrink-0">
        <Icon className="h-3.5 w-3.5 text-progress-deep" />
      </span>
      <span>{children}</span>
    </div>
  );
}
