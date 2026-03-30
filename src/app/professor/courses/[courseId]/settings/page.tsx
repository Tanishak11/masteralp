"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Settings } from "lucide-react";

export default function CourseSettingsPage() {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-lg font-semibold">Course Settings</h2>
        <p className="text-sm text-muted-foreground">
          Configure course-level preferences and defaults.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col items-center py-16">
          <div className="h-12 w-12 rounded-xl bg-zinc-100 flex items-center justify-center mb-4">
            <Settings className="h-6 w-6 text-zinc-400" />
          </div>
          <h3 className="font-medium mb-1">Settings coming soon</h3>
          <p className="text-sm text-muted-foreground text-center max-w-sm">
            Course-wide default policies, grading preferences, and collaboration settings will be configurable here.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
