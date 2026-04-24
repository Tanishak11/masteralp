import {
  ShieldCheck,
  Zap,
  Users,
  Headphones,
  Lock,
  Eye,
  Sparkles,
  Clock,
} from "lucide-react";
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
  /**
   * Optional illustration rendered above the form card (e.g. shield, envelope,
   * key). Use an inline SVG or JSX — sized around 120×120.
   */
  illustration?: React.ReactNode;
  /**
   * If true, render the bottom trust strip ("Built with trust. Designed for
   * learners.") under the form. Default true — pages can opt out when they
   * need a more compact layout.
   */
  showTrustStrip?: boolean;
  children: React.ReactNode;
};

const SIDEBAR_FEATURES = [
  {
    icon: ShieldCheck,
    title: "Secure & Private",
    body: "Enterprise-grade security to protect your data.",
  },
  {
    icon: Zap,
    title: "Seamless Access",
    body: "Quick sign-in and easy account recovery.",
  },
  {
    icon: Users,
    title: "Built for Learners",
    body: "Designed for students, educators, and institutions.",
  },
  {
    icon: Headphones,
    title: "Always Here",
    body: "Reliable support when you need it most.",
  },
];

const TRUST_STRIP = [
  {
    icon: Lock,
    title: "Enterprise Security",
    body: "Encryption, compliance, and best-in-class protection.",
  },
  {
    icon: Eye,
    title: "User First Design",
    body: "Clean, distraction-free flows that just work.",
  },
  {
    icon: Sparkles,
    title: "Reliable Access",
    body: "Built for speed, uptime, and global availability.",
  },
  {
    icon: Clock,
    title: "Support You Can Trust",
    body: "Real people. Real support. Whenever you need it.",
  },
];

/**
 * Shared split-screen shell for the auth + billing flow. Left pane shows
 * brand, value proposition, and a stack of trust features. Right pane
 * contains the form + optional illustration + optional trust strip below.
 *
 * All props from the previous shell are preserved so existing pages keep
 * working.
 */
export function AuthShell({
  heroTitle,
  heroSubtitle,
  heroDescription,
  step,
  stepsComplete,
  formMaxWidth = "sm",
  footer,
  illustration,
  showTrustStrip = true,
  children,
}: AuthShellProps) {
  const formWidthClass =
    formMaxWidth === "md" ? "max-w-[460px]" : "max-w-[420px]";

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <div className="flex flex-1">
        {/* Left: brand hero (desktop only) */}
        <aside className="hidden lg:flex lg:w-[44%] xl:w-[40%] gradient-hero-dark relative overflow-hidden flex-col justify-between p-12 xl:p-16">
          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-12">
              <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shadow-lg shadow-teal-500/30">
                <span className="text-white text-xl font-bold tracking-tight">
                  M
                </span>
              </div>
              <div>
                <div className="text-2xl font-bold text-white tracking-tight leading-none">
                  MasterAlp
                </div>
                <div className="text-xs text-white/50 mt-0.5">
                  Adaptive Learning Platform
                </div>
              </div>
            </div>

            <div className="h-px w-16 bg-teal-400/60 mb-8" />

            <h1 className="text-3xl xl:text-[34px] font-bold text-white leading-[1.15] tracking-tight mb-5">
              {heroTitle}
              {heroSubtitle ? (
                <>
                  <br />
                  <span className="text-teal-300">{heroSubtitle}</span>
                </>
              ) : null}
            </h1>
            {heroDescription ? (
              <p className="text-slate-300/80 text-base leading-relaxed max-w-md">
                {heroDescription}
              </p>
            ) : null}
          </div>

          {/* Feature stack */}
          <div className="relative z-10 space-y-4 mt-10">
            {SIDEBAR_FEATURES.map((feature) => (
              <div key={feature.title} className="flex gap-3">
                <div className="h-9 w-9 rounded-lg bg-white/10 backdrop-blur ring-1 ring-white/15 flex items-center justify-center shrink-0">
                  <feature.icon className="h-4 w-4 text-teal-300" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {feature.title}
                  </p>
                  <p className="text-xs text-slate-400/90 leading-relaxed mt-0.5">
                    {feature.body}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Decorative orbs */}
          <div className="pointer-events-none absolute -top-32 -right-32 h-96 w-96 rounded-full bg-teal-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl" />
        </aside>

        {/* Right: form + optional progress bar + footer */}
        <main className="flex-1 flex items-center justify-center p-6 sm:p-10">
          <div className={cn("w-full", formWidthClass)}>
            {/* Mobile brand mark */}
            <div className="lg:hidden flex flex-col items-center mb-8 gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shadow-lg shadow-teal-500/30">
                  <span className="text-white text-lg font-bold">M</span>
                </div>
                <span className="text-xl font-bold tracking-tight">
                  MasterAlp
                </span>
              </div>
            </div>

            {step ? (
              <FlowProgress
                step={step}
                complete={stepsComplete}
                className="mb-7"
              />
            ) : null}

            {illustration ? (
              <div className="mb-5 flex justify-center">{illustration}</div>
            ) : null}

            {children}

            {footer ? (
              <div className="mt-7 flex items-center justify-center">
                {footer}
              </div>
            ) : null}
          </div>
        </main>
      </div>

      {/* Trust strip — bottom of page, desktop only */}
      {showTrustStrip ? (
        <footer className="hidden lg:block border-t border-border/60 bg-muted/30">
          <div className="max-w-7xl mx-auto px-10 py-6">
            <div className="grid grid-cols-5 gap-6 items-start">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5 text-white" />
                </div>
                <div>
                  <p className="text-sm font-semibold leading-tight">
                    Built with trust.
                  </p>
                  <p className="text-sm font-semibold leading-tight">
                    Designed for learners.
                  </p>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                    Every auth flow is crafted to be intuitive, secure, and
                    focused on what matters most — your learning journey.
                  </p>
                </div>
              </div>
              {TRUST_STRIP.map((item) => (
                <div key={item.title} className="flex gap-2.5">
                  <item.icon className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold">{item.title}</p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed mt-0.5">
                      {item.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
