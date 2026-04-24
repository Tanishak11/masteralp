"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Mail,
  Phone,
  Headphones,
  Building2,
  Calendar,
  CheckCircle2,
  Loader2,
  ArrowRight,
} from "lucide-react";

const REASONS = [
  "Book a demo",
  "Pricing for my institution",
  "Security review",
  "Custom deployment",
  "General question",
] as const;

export default function ContactPage() {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const payload = {
      name: formData.get("name"),
      email: formData.get("email"),
      institution: formData.get("institution"),
      role: formData.get("role"),
      reason: formData.get("reason"),
      message: formData.get("message"),
    };

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to send message");
      }
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <section className="max-w-2xl mx-auto px-6 py-32 text-center">
        <div className="mb-6 flex justify-center">
          <div className="h-16 w-16 rounded-full bg-green-500/10 flex items-center justify-center">
            <CheckCircle2 className="h-8 w-8 text-green-600" />
          </div>
        </div>
        <h1 className="text-3xl font-bold tracking-tight mb-4">
          Message received
        </h1>
        <p className="text-muted-foreground mb-8 leading-relaxed">
          Thanks for reaching out. A member of our team will respond within one
          business day.
        </p>
        <div className="flex flex-col sm:flex-row justify-center gap-3">
          <Button
            asChild
            className="brand-gradient border-0 shadow-lg shadow-teal-500/20"
          >
            <Link href="/register">
              Get started <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">Back to home</Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-teal-50/40 via-background to-background dark:from-teal-950/20" />
        <div className="max-w-7xl mx-auto px-6 pt-20 pb-12 text-center">
          <p className="text-sm font-semibold text-primary mb-4">
            Let&apos;s start a conversation.
          </p>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.05] mb-6 text-balance">
            We&apos;d love to hear
            <br />
            from <span className="text-primary">you.</span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Have a question, need help, or want a demo? We&apos;re here for
            you.
          </p>
        </div>
      </section>

      {/* FORM + SIDE RAIL */}
      <section className="max-w-7xl mx-auto px-6 pb-20">
        <div className="grid lg:grid-cols-[1.3fr_1fr] gap-8">
          <div className="rounded-2xl border border-border/60 bg-card p-6 sm:p-8">
            <h2 className="text-xl font-bold tracking-tight mb-1">
              Send us a message
            </h2>
            <p className="text-sm text-muted-foreground mb-6">
              Tell us a bit about you and what you&apos;re looking for.
            </p>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Full name</Label>
                  <Input
                    id="name"
                    name="name"
                    required
                    placeholder="Dr. Sarah Chen"
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email address</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    required
                    placeholder="sarah@university.edu"
                    className="h-11"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="institution">Institution</Label>
                  <Input
                    id="institution"
                    name="institution"
                    placeholder="University of Example"
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role">Your role</Label>
                  <Select name="role">
                    <SelectTrigger id="role" className="h-11">
                      <SelectValue placeholder="Select role" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="professor">
                        Professor / Instructor
                      </SelectItem>
                      <SelectItem value="department-chair">
                        Department chair
                      </SelectItem>
                      <SelectItem value="dean">Dean / Provost</SelectItem>
                      <SelectItem value="instructional-designer">
                        Instructional designer
                      </SelectItem>
                      <SelectItem value="it-admin">IT / LMS admin</SelectItem>
                      <SelectItem value="student">Student</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="reason">Subject</Label>
                <Select name="reason" defaultValue={REASONS[0]}>
                  <SelectTrigger id="reason" className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="message">Message</Label>
                <Textarea
                  id="message"
                  name="message"
                  required
                  rows={5}
                  placeholder="How can we help you?"
                />
              </div>

              {error && (
                <p className="text-sm text-destructive">{error}</p>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    Send Message
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          </div>

          <div className="space-y-3">
            <ContactRow
              icon={Building2}
              title="Talk to Sales"
              body="Learn how MasterAlp can transform your institution."
            />
            <ContactRow
              icon={Headphones}
              title="Customer Support"
              body="Get help from our support team."
            />
            <ContactRow
              icon={Mail}
              title="General Inquiries"
              body="info@masteralp.com"
            />
            <ContactRow
              icon={Phone}
              title="Phone"
              body="+1 (650) 123-4567"
            />

            <div className="rounded-2xl border border-border/60 bg-muted/30 p-5 space-y-2">
              <p className="text-sm font-semibold">Response time</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                We typically respond within{" "}
                <span className="font-semibold text-foreground">
                  1 business day
                </span>
                .
              </p>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-teal-50 to-blue-50 dark:from-teal-950/30 dark:to-blue-950/30 border border-primary/20 p-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center">
                  <Calendar className="h-5 w-5 text-white" />
                </div>
                <div>
                  <p className="text-sm font-bold">Schedule a Demo</p>
                  <p className="text-[11px] text-muted-foreground">
                    See MasterAlp in action.
                  </p>
                </div>
              </div>
              <Button
                asChild
                className="w-full h-10 brand-gradient border-0 shadow-md shadow-teal-500/20"
              >
                <a href="mailto:hello@masteralp.com?subject=Demo%20request">
                  Book a Demo
                </a>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function ContactRow({
  icon: Icon,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-4 flex items-start gap-3">
      <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-400/20 to-blue-500/20 flex items-center justify-center shrink-0">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground leading-relaxed">{body}</p>
      </div>
    </div>
  );
}
