import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — MasterAlp",
  description:
    "How MasterAlp collects, uses, and protects student and faculty data.",
};

const LAST_UPDATED = "May 7, 2026";

/**
 * Plain-English Privacy Policy for the early pilot phase. This page is
 * required for state privacy laws (CA, VA, CO, CT) and for university
 * procurement reviews. Counsel must review before any institutional
 * outreach — replace the placeholder addresses below with real values.
 */
export default function PrivacyPolicyPage() {
  return (
    <article className="max-w-3xl mx-auto px-6 py-16 prose prose-slate dark:prose-invert">
      <h1>Privacy Policy</h1>
      <p className="text-sm text-muted-foreground">
        Last updated: {LAST_UPDATED}
      </p>

      <p>
        MasterAlp (&ldquo;we&rdquo;, &ldquo;us&rdquo;) is an adaptive
        learning platform built for higher-education courses. This policy
        explains what we collect, why we collect it, and the choices you
        have. We aim to follow the data-handling principles set out in
        FERPA and GDPR, but MasterAlp is an early-stage product and is
        not currently SOC 2 audited or ISO 27001 certified.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Account information</strong> — name, email, role
          (student / professor / admin), and the institution you signed
          up under.
        </li>
        <li>
          <strong>Course data</strong> — courses you create or are
          enrolled in, materials uploaded by professors, assessments,
          and the answers you submit.
        </li>
        <li>
          <strong>Learning signals</strong> — confidence ratings,
          mastery scores, time-on-task, and interaction events used to
          power the adaptive engine.
        </li>
        <li>
          <strong>Operational data</strong> — IP address, browser user
          agent, and structured logs needed to operate the service and
          investigate abuse.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To deliver assessments, study plans, and feedback.</li>
        <li>
          To power the misconception classifier and other adaptive
          features. Anonymised, aggregated learning signals may be used
          internally to improve the engine.
        </li>
        <li>
          To operate the platform — billing, security, customer
          support.
        </li>
        <li>
          To send transactional email (verification, password reset,
          weekly digest if enabled).
        </li>
      </ul>

      <h2>How we do <em>not</em> use it</h2>
      <ul>
        <li>We do not sell personal data.</li>
        <li>
          We do not use student answers, materials, or PII to train
          third-party AI models. LLM calls are made under
          provider-specific opt-out terms; see Sub-processors below.
        </li>
        <li>
          We do not run retargeting or third-party advertising trackers
          on the product surface.
        </li>
      </ul>

      <h2>Sub-processors</h2>
      <ul>
        <li>Google Cloud Run + Cloud Storage (hosting).</li>
        <li>Supabase Postgres (primary database).</li>
        <li>Anthropic, OpenAI, Google Gemini (LLM inference).</li>
        <li>Stripe (billing, when applicable).</li>
        <li>Resend or SendGrid (transactional email).</li>
        <li>Sentry (error monitoring; PII redacted at the edge).</li>
      </ul>

      <h2>Your rights</h2>
      <p>
        You can export or delete your data from{" "}
        <Link href="/student/settings">Settings → Privacy</Link>.
        Institutional admins can additionally request bulk export or
        deletion by emailing privacy@masteralp.com. We honour
        well-formed FERPA, GDPR (Art. 15 / 17), and CCPA requests; if
        you&apos;re unsure which framework applies to you, just reach
        out and we&apos;ll route the request.
      </p>

      <h2>Children</h2>
      <p>
        MasterAlp is built for higher education. We do not knowingly
        collect data from children under 13. If you believe a child
        has signed up, contact privacy@masteralp.com and we will
        remove the account.
      </p>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit (TLS 1.2+) and at rest by our
        managed database and storage providers. Access is role-scoped
        and audited. See <Link href="/security">Security</Link> for
        more on the controls we follow.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        Material changes will be announced in-product at least 14 days
        before they take effect. Editorial corrections appear silently
        with the &ldquo;Last updated&rdquo; date bumped above.
      </p>

      <h2>Contact</h2>
      <p>
        Questions: <a href="mailto:privacy@masteralp.com">privacy@masteralp.com</a>.
        We reply to legitimate requests within 30 days.
      </p>
    </article>
  );
}
