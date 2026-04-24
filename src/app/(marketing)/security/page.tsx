import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  ShieldCheck,
  Lock,
  Users,
  Server,
  Activity,
  ArrowRight,
  BadgeCheck,
  CloudOff,
  Download,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Security — MasterAlp",
  description:
    "Enterprise-grade security, privacy, and compliance you can trust.",
};

const PILLARS = [
  {
    icon: Lock,
    title: "Data Encryption",
    body: "AES-256 encryption at rest and in transit.",
  },
  {
    icon: Users,
    title: "Access Controls",
    body: "Role-based access and least privilege.",
  },
  {
    icon: Server,
    title: "Secure Infrastructure",
    body: "Hosted on leading cloud infrastructure.",
  },
  {
    icon: Activity,
    title: "24×7 Monitoring",
    body: "Continuous monitoring and threat detection.",
  },
];

const BADGES = ["SOC 2", "FERPA", "GDPR", "ISO 27001"];

export default function SecurityPage() {
  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden gradient-hero-dark">
        <div className="relative z-10 max-w-7xl mx-auto px-6 pt-24 pb-20 grid lg:grid-cols-[1.1fr_1fr] gap-12 items-center text-white">
          <div>
            <p className="text-sm font-semibold text-teal-300 mb-4">
              Our foundation.
            </p>
            <h1 className="text-4xl md:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.05] mb-6 text-balance">
              Security. Privacy.
              <br />
              Your trust is{" "}
              <span className="text-teal-300">our foundation.</span>
            </h1>
            <p className="text-lg text-white/75 leading-relaxed max-w-xl">
              We protect your data with enterprise-grade security and unwavering
              compliance.
            </p>
          </div>

          <div className="relative isometric-blob">
            <div className="relative h-60 w-60 mx-auto rounded-3xl bg-white/5 backdrop-blur border border-white/10 flex items-center justify-center">
              <div className="h-32 w-32 rounded-full bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shadow-2xl shadow-teal-500/40">
                <ShieldCheck className="h-16 w-16 text-white" />
              </div>
              <div className="absolute top-6 right-6 h-10 w-10 rounded-xl bg-white/10 backdrop-blur flex items-center justify-center">
                <Lock className="h-5 w-5 text-teal-300" />
              </div>
              <div className="absolute bottom-6 left-6 h-10 w-10 rounded-xl bg-white/10 backdrop-blur flex items-center justify-center">
                <BadgeCheck className="h-5 w-5 text-teal-300" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BUILT FOR SECURITY */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4 text-balance">
            Built for security
          </h2>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Every layer of MasterAlp is designed to protect your data and
            respect your privacy.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {PILLARS.map((p) => (
            <div
              key={p.title}
              className="rounded-2xl border border-border/60 bg-card p-6 text-center space-y-3 hover:shadow-lg hover:shadow-teal-500/10 hover:-translate-y-0.5 transition-all"
            >
              <div className="mx-auto h-12 w-12 rounded-xl bg-gradient-to-br from-teal-400/20 to-blue-500/20 flex items-center justify-center">
                <p.icon className="h-6 w-6 text-primary" />
              </div>
              <p className="text-sm font-semibold">{p.title}</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {p.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* COMPLIANCE */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-7xl mx-auto px-6 py-16">
          <div className="text-center mb-8">
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight mb-3">
              Compliance & Certifications
            </h2>
            <p className="text-sm text-muted-foreground max-w-lg mx-auto">
              We meet the standards that educational institutions and
              enterprises require.
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-3xl mx-auto">
            {BADGES.map((b) => (
              <div
                key={b}
                className="rounded-2xl border border-border/60 bg-card p-6 flex items-center gap-3"
              >
                <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <BadgeCheck className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-bold">{b}</p>
                  <p className="text-[10px] text-muted-foreground">
                    Compliant
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* YOUR DATA YOUR RIGHTS */}
      <section className="border-t border-border/60">
        <div className="max-w-5xl mx-auto px-6 py-20">
          <div className="rounded-3xl border border-border/60 bg-card p-8 md:p-10 grid md:grid-cols-[1.2fr_1fr] gap-8 items-center">
            <div>
              <h2 className="text-2xl md:text-3xl font-bold tracking-tight mb-3 text-balance">
                Your data. Your rights.
              </h2>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                We never sell your data. You own your data, and you can export
                or delete it anytime.
              </p>
              <Link
                href="/contact"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "inline-flex items-center gap-2",
                )}
              >
                Read our Privacy Policy <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="space-y-3">
              <DataRight icon={Download}>
                Export your data as JSON or CSV
              </DataRight>
              <DataRight icon={CloudOff}>
                Delete your data at any time
              </DataRight>
              <DataRight icon={ShieldCheck}>
                No AI training on your data
              </DataRight>
            </div>
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-7xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4 text-balance">
            Questions about security?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Our team is happy to share our detailed security documentation and
            compliance reports.
          </p>
          <Link
            href="/contact"
            className={cn(
              buttonVariants({ size: "lg" }),
              "brand-gradient h-12 px-8 border-0 shadow-lg shadow-teal-500/20",
            )}
          >
            Talk to our team <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}

function DataRight({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-background p-3">
      <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <p className="text-sm font-medium">{children}</p>
    </div>
  );
}
