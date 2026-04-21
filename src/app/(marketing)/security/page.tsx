import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  Shield,
  Lock,
  Server,
  Eye,
  FileCheck,
  KeyRound,
  Users,
  ArrowRight,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Security & Privacy — MasterAlp",
  description:
    "FERPA-compliant by design. End-to-end encryption, data residency, audit logging, and a strict no-training policy on student data.",
};

const PILLARS = [
  {
    icon: Shield,
    title: "FERPA-compliant by design",
    body: "Built specifically for higher education. Student records (PII, grades, attempts, mastery profiles) are isolated per institution and access-controlled by role. We treat your students' data with the legal protections they're entitled to.",
  },
  {
    icon: Lock,
    title: "Encryption everywhere",
    body: "TLS 1.3 in transit. AES-256 at rest via PostgreSQL transparent encryption. Passwords are bcrypt-hashed with cost 12. Session tokens are JWTs signed with a server-only secret rotated on schedule.",
  },
  {
    icon: KeyRound,
    title: "Authentication you can trust",
    body: "NextAuth v5 with credentials provider out of the box. Password reset and email verification flows. Institution plans add SSO/SAML/OIDC for Google Workspace, Microsoft Entra, and OneLogin.",
  },
  {
    icon: Eye,
    title: "Strict no-training policy",
    body: "MasterAlp does not train AI models on your data — ever. AI requests go to your chosen provider (OpenAI, Anthropic, Gemini) and the response is not retained beyond what's needed to render it. Institution plans support on-premise/private endpoints.",
  },
  {
    icon: Server,
    title: "Data residency you control",
    body: "Default deployments run on Vercel + Supabase in your chosen region. Institution plans support EU-only, US-only, or fully self-hosted deployments on Google Cloud Run or AWS Fargate.",
  },
  {
    icon: FileCheck,
    title: "Audit logs and access control",
    body: "Every administrative action — user role changes, course modifications, intervention messages, retake approvals — is captured in an immutable audit log. Exportable at any time for compliance review.",
  },
];

const COMPLIANCE_ITEMS = [
  {
    title: "FERPA",
    body: "Student record protections enforced at the data layer. Per-institution tenant isolation. Role-based access control on every endpoint.",
  },
  {
    title: "GDPR",
    body: "Data export and deletion APIs available to every user. Consent capture during onboarding. Right-to-be-forgotten workflow.",
  },
  {
    title: "SOC 2 (in progress)",
    body: "MasterAlp inherits Vercel and Supabase's SOC 2 Type II controls. We are working toward MasterAlp-specific certification with a target completion of Q4 2026.",
  },
  {
    title: "Penetration testing",
    body: "Third-party security audits scheduled annually. Vulnerability disclosure program at security@masteralp.com. Critical bugs patched within 24 hours.",
  },
];

const PRACTICES = [
  "Bcrypt password hashing (cost 12)",
  "JWT session tokens with rotating secrets",
  "Email verification on signup",
  "Rate limiting on auth + sensitive endpoints",
  "CSRF protection via NextAuth",
  "Strict CSP, HSTS, X-Frame-Options security headers",
  "Per-route role-based authorization (requireAuth)",
  "Server-side validation with Zod on every input",
  "Structured JSON logging (Cloud Logging compatible)",
  "Health check + uptime monitoring endpoints",
  "Automated database migration safety",
  "Email verification + password reset with token expiry",
];

export default function SecurityPage() {
  return (
    <>
      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-16 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-sm text-muted-foreground mb-6">
          <Sparkles className="h-3.5 w-3.5" />
          Security & Privacy
        </div>
        <h1 className="text-5xl font-bold tracking-tight leading-[1.1] mb-6">
          Built for higher ed.
          <br />
          <span className="text-muted-foreground/60">Compliant by design.</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
          MasterAlp is built around the trust model real universities require:
          FERPA-aware data handling, institution-level isolation, and a no-AI-training
          policy on student data.
        </p>
      </section>

      {/* Pillars */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <div className="grid md:grid-cols-2 gap-6">
          {PILLARS.map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.title}
                className="rounded-xl border border-border/60 bg-background p-6"
              >
                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                  <Icon className="h-5 w-5 text-primary" />
                </div>
                <h3 className="text-lg font-semibold mb-2">{p.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{p.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Compliance */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-2xl font-bold tracking-tight mb-3">
              Compliance and certifications
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              We meet the regulatory bar that higher-education institutions
              require — and we&rsquo;re transparent about what&rsquo;s in place vs.
              what&rsquo;s in progress.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            {COMPLIANCE_ITEMS.map((c) => (
              <div
                key={c.title}
                className="rounded-xl border border-border/60 bg-background p-6"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="h-9 w-9 rounded-lg bg-success/10 flex items-center justify-center">
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  </div>
                  <h3 className="text-base font-semibold">{c.title}</h3>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {c.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Engineering practices */}
      <section className="border-t border-border/60">
        <div className="max-w-4xl mx-auto px-6 py-20">
          <div className="text-center mb-10">
            <div className="h-12 w-12 rounded-xl bg-info/10 flex items-center justify-center mx-auto mb-5">
              <Users className="h-6 w-6 text-info" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight mb-3">
              Engineering practices
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              The day-to-day controls that keep MasterAlp safe and observable.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-x-8 gap-y-3">
            {PRACTICES.map((p) => (
              <div key={p} className="flex items-start gap-2.5 text-sm">
                <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
                <span>{p}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl font-bold tracking-tight mb-4">
            Need a security review?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            MasterAlp sales engineers can walk through our security model with your
            IT or compliance team. We&rsquo;re happy to share architecture
            diagrams, data flow maps, and our security questionnaire responses.
          </p>
          <Link
            href="/contact"
            className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
          >
            Talk to security <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
