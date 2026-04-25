"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  BookOpen,
  Brain,
  Flame,
  Target,
  X,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";

const TOUR_STEPS = [
  {
    icon: BookOpen,
    title: "Your courses",
    description:
      "View your enrolled courses, access assessments, and track your progress in each class.",
    color: "bg-info/10 text-info",
  },
  {
    icon: Target,
    title: "Confidence-based assessments",
    description:
      "When answering questions, you'll rate your confidence. This helps MasterAlp identify what you truly know vs. lucky guesses.",
    color: "bg-success/10 text-success",
  },
  {
    icon: Brain,
    title: "Personalized study plans",
    description:
      "After each assessment, MasterAlp generates a custom study plan with missions targeting your specific weak areas.",
    color: "bg-purple-500/10 text-purple-600",
  },
  {
    icon: Flame,
    title: "Stay on track with streaks",
    description:
      "Complete study missions daily to build your streak. Consistent practice leads to mastery.",
    color: "bg-orange-500/10 text-orange-600",
  },
];

const STORAGE_KEY = "masteralp-tour-dismissed";

export function WelcomeTour() {
  const [step, setStep] = useState(0);
  // Defer the localStorage read to after mount so server and first client
  // render agree (both render nothing), then flip to visible if undismissed.
  // The synchronous setState here is intentional — it's a one-time hydration
  // tweak, not a cascading render trigger.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!localStorage.getItem(STORAGE_KEY)) setVisible(true);
  }, []);

  function dismiss() {
    setVisible(false);
    localStorage.setItem(STORAGE_KEY, "true");
  }

  if (!visible) return null;

  const current = TOUR_STEPS[step];
  const Icon = current.icon;
  const isLast = step === TOUR_STEPS.length - 1;

  return (
    <Card className="mb-6 border-primary/20 relative overflow-hidden">
      <div className="absolute top-0 left-0 right-0 h-1 bg-muted">
        <div
          className="h-full bg-primary transition-all duration-300"
          style={{ width: `${((step + 1) / TOUR_STEPS.length) * 100}%` }}
        />
      </div>
      <CardContent className="pt-8 pb-6">
        <button
          onClick={dismiss}
          className="absolute top-3 right-3 h-8 w-8 rounded-md flex items-center justify-center hover:bg-muted transition-colors"
          aria-label="Dismiss tour"
        >
          <X className="h-4 w-4 text-muted-foreground" />
        </button>

        <div className="flex flex-col sm:flex-row items-start gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${current.color}`}
          >
            <Icon className="h-6 w-6" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-muted-foreground mb-1">
              Step {step + 1} of {TOUR_STEPS.length}
            </p>
            <h3 className="text-lg font-semibold mb-1">{current.title}</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {current.description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between mt-6">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setStep((s) => s - 1)}
            disabled={step === 0}
          >
            <ChevronLeft className="mr-1 h-4 w-4" />
            Back
          </Button>

          <div className="flex gap-1.5">
            {TOUR_STEPS.map((_, i) => (
              <div
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === step ? "w-6 bg-primary" : "w-1.5 bg-muted-foreground/20"
                }`}
              />
            ))}
          </div>

          {isLast ? (
            <Button size="sm" onClick={dismiss}>
              Get started
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setStep((s) => s + 1)}>
              Next
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
