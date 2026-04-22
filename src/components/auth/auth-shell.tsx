import { GraduationCap } from "lucide-react";
import { FlowProgress, type FlowStep } from "./flow-progress";
import { cn } from "@/lib/utils";

type AuthShellProps = {
  /** Hero headline on the left panel (desktop only). */
  heroTitle: React.ReactNode;
  /** Optional muted continuation of the heading, e.g. "before you log in." */
  heroSubtitle?: React.ReactNode;
  /** Paragraph below the heading. */
  heroDescription?: React.ReactNode;
  /** Current step in the sign-up flow. Omit to hide the progress bar. */
  step?: FlowStep;
  /** If true, all steps including `step` show as complete (used on success pages). */
  stepsComplete?: boolean;
  /** Max width of the form column. Defaults to 400px to fit the widest existing form. */
  formMaxWidth?: "sm" | "md";
  /** Content below the form card — e.g. the Sign-out link on /billing. */
  footer?: React.ReactNode;
  children: React.ReactNode;
};

/**
 * Shared split-screen shell for the auth + billing flow. Lifts the
 * dark-hero-left + form-right pattern that the auth pages were
 * duplicating inline so /billing and /billing/success can sit in the
 * same visual language.
 */
export function AuthShell({
  heroTitle,
  heroSubtitle,
  heroDescription,
  step,
  stepsComplete,
  formMaxWidth = "sm",
  footer,
  children,
}: AuthShellProps) {
  const formWidthClass =
    formMaxWidth === "md" ? "max-w-[440px]" : "max-w-[400px]";

  return (
    <div className="min-h-screen flex bg-background">
      {/* Left: brand hero (desktop only) */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 relative overflow-hidden items-center justify-center">
        <div className="relative z-10 px-16 max-w-lg">
          <div className="flex items-center gap-3 mb-10">
            <div className="h-10 w-10 rounded-xl bg-white/10 backdrop-blur flex items-center justify-center ring-1 ring-white/20">
              <GraduationCap className="h-5 w-5 text-white" />
            </div>
            <span className="text-2xl font-semibold text-white tracking-tight">
              MasterAlp
            </span>
          </div>
          <h1 className="text-4xl font-bold text-white mb-4 leading-[1.15] tracking-tight">
            {heroTitle}
            {heroSubtitle ? (
              <>
                <br />
                <span className="text-white/50">{heroSubtitle}</span>
              </>
            ) : null}
          </h1>
          {heroDescription ? (
            <p className="text-slate-400 text-lg leading-relaxed">
              {heroDescription}
            </p>
          ) : null}
        </div>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-teal-900/25 via-transparent to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-slate-700/50 to-transparent" />
      </div>

      {/* Right: form + optional progress bar + footer */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className={cn("w-full", formWidthClass)}>
          <div className="lg:hidden flex items-center mb-8">
            <img
              src="/logo-horizontal.png"
              alt="MasterAlp"
              className="h-24 w-auto"
            />
          </div>

          {step ? (
            <FlowProgress
              step={step}
              complete={stepsComplete}
              className="mb-8"
            />
          ) : null}

          {children}

          {footer ? (
            <div className="mt-8 flex items-center justify-center">
              {footer}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
