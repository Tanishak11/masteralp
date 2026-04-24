"use client";

import { RefreshCw, BookOpen, PenLine, FileCheck2 } from "lucide-react";
import { SatelliteIllustration } from "@/components/auth/illustrations";

export default function OfflinePage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-xl">
        {/* Brand mark */}
        <div className="flex items-center justify-center gap-2.5 mb-8">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shadow-lg shadow-teal-500/30">
            <span className="text-white text-lg font-bold">M</span>
          </div>
          <span className="text-xl font-bold tracking-tight">MasterAlp</span>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card p-8 text-center space-y-5">
          <div className="flex justify-center">
            <SatelliteIllustration />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              You&apos;re offline
            </h1>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              No internet connection detected. Some features may be
              unavailable.
            </p>
          </div>

          <div className="rounded-xl border border-border/60 bg-muted/30 p-5 text-left space-y-3">
            <p className="text-sm font-semibold">What you can do:</p>
            <ActionRow icon={BookOpen}>Review downloaded materials</ActionRow>
            <ActionRow icon={FileCheck2}>Practice with offline quizzes</ActionRow>
            <ActionRow icon={PenLine}>Write notes and bookmarks</ActionRow>
            <p className="text-xs text-muted-foreground italic pt-2 border-t border-border/40">
              We&apos;ll sync your progress when you&apos;re back online.
            </p>
          </div>

          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 w-full h-11 rounded-lg brand-gradient text-white font-medium shadow-lg shadow-teal-500/20 hover:brightness-105 transition-all"
          >
            <RefreshCw className="h-4 w-4" />
            Retry Connection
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
    <div className="flex items-center gap-2.5 text-sm">
      <div className="h-7 w-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
        <Icon className="h-3.5 w-3.5 text-primary" />
      </div>
      <span>{children}</span>
    </div>
  );
}
