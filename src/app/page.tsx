import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { GraduationCap, ArrowRight, BarChart3, RefreshCcw, Brain } from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-border">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-zinc-950 flex items-center justify-center">
              <GraduationCap className="h-4.5 w-4.5 text-white" />
            </div>
            <span className="text-lg font-semibold tracking-tight">Atlas</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/login" className={cn(buttonVariants({ variant: "ghost" }))}>
              Sign in
            </Link>
            <Link href="/register" className={cn(buttonVariants())}>
              Get started
            </Link>
          </div>
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-6 pt-24 pb-20">
        <div className="max-w-3xl">
          <h1 className="text-5xl font-bold tracking-tight leading-[1.1] mb-6">
            Turn every assessment into
            <br />
            <span className="text-zinc-400">a learning opportunity.</span>
          </h1>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl leading-relaxed">
            Atlas diagnoses learning gaps, delivers personalized remediation, and
            enables structured score recovery — powered by AI, controlled by professors.
          </p>
          <div className="flex items-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
            >
              Start free <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 px-8")}
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <section className="border-t border-border bg-zinc-50/50">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="grid md:grid-cols-3 gap-8">
            <div className="space-y-3">
              <div className="h-10 w-10 rounded-lg bg-zinc-100 flex items-center justify-center">
                <Brain className="h-5 w-5 text-zinc-700" />
              </div>
              <h3 className="text-lg font-semibold">AI-Powered Diagnostics</h3>
              <p className="text-muted-foreground leading-relaxed">
                Pinpoint exactly where students struggle by topic, concept, and
                learning objective — not just what they got wrong.
              </p>
            </div>
            <div className="space-y-3">
              <div className="h-10 w-10 rounded-lg bg-zinc-100 flex items-center justify-center">
                <RefreshCcw className="h-5 w-5 text-zinc-700" />
              </div>
              <h3 className="text-lg font-semibold">Structured Retakes</h3>
              <p className="text-muted-foreground leading-relaxed">
                Generate comparable retake assessments from question banks or AI,
                with professor-controlled recovery policies.
              </p>
            </div>
            <div className="space-y-3">
              <div className="h-10 w-10 rounded-lg bg-zinc-100 flex items-center justify-center">
                <BarChart3 className="h-5 w-5 text-zinc-700" />
              </div>
              <h3 className="text-lg font-semibold">Deep Insights</h3>
              <p className="text-muted-foreground leading-relaxed">
                See class-wide weak topics, student mastery profiles, and
                remediation effectiveness — all in one dashboard.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
