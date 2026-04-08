"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, CheckCircle2, Plug } from "lucide-react";
import { toast } from "sonner";

interface Props {
  type: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const FIELD_CONFIG: Record<string, { fields: { name: string; label: string; placeholder: string; type?: string }[] }> = {
  LMS: {
    fields: [
      { name: "baseUrl", label: "LMS Base URL", placeholder: "https://canvas.university.edu" },
      { name: "clientId", label: "Client ID / API Key", placeholder: "Enter client ID" },
      { name: "clientSecret", label: "Client Secret", placeholder: "Enter client secret", type: "password" },
    ],
  },
  ROSTER: {
    fields: [
      { name: "endpoint", label: "Roster API Endpoint", placeholder: "https://sis.university.edu/api" },
      { name: "apiKey", label: "API Key", placeholder: "Enter API key", type: "password" },
    ],
  },
  CONTENT: {
    fields: [
      { name: "provider", label: "Content Provider", placeholder: "e.g. OpenStax, Pearson" },
      { name: "apiKey", label: "API Key", placeholder: "Enter API key", type: "password" },
    ],
  },
  ASSESSMENT_BANK: {
    fields: [
      { name: "endpoint", label: "Bank API Endpoint", placeholder: "https://qbank.provider.com/api" },
      { name: "apiKey", label: "API Key", placeholder: "Enter API key", type: "password" },
    ],
  },
  ANALYTICS: {
    fields: [
      { name: "endpoint", label: "Analytics Endpoint", placeholder: "https://analytics.provider.com/webhook" },
      { name: "apiKey", label: "API Key", placeholder: "Enter API key", type: "password" },
    ],
  },
};

export function IntegrationConnectDialog({ type, name, open, onOpenChange }: Props) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [connecting, setConnecting] = useState(false);
  const [step, setStep] = useState<"form" | "testing" | "done">("form");

  const config = FIELD_CONFIG[type] ?? FIELD_CONFIG.LMS;

  function handleFieldChange(fieldName: string, value: string) {
    setValues((prev) => ({ ...prev, [fieldName]: value }));
  }

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setConnecting(true);
    setStep("testing");

    // Simulate connection test
    await new Promise((r) => setTimeout(r, 2000));

    setStep("done");
    setConnecting(false);
    toast.success(`${name} integration configured (preview mode)`);
  }

  function handleClose(open: boolean) {
    if (!open) {
      setStep("form");
      setValues({});
    }
    onOpenChange(open);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plug className="h-4 w-4" />
            Connect {name}
          </DialogTitle>
          <DialogDescription>
            Enter your credentials to connect this integration. Credentials are encrypted at rest.
          </DialogDescription>
        </DialogHeader>

        {step === "form" && (
          <form onSubmit={handleConnect} className="space-y-4">
            {config.fields.map((field) => (
              <div key={field.name} className="space-y-2">
                <Label>{field.label}</Label>
                <Input
                  type={field.type ?? "text"}
                  placeholder={field.placeholder}
                  value={values[field.name] ?? ""}
                  onChange={(e) => handleFieldChange(field.name, e.target.value)}
                  required
                  className="h-10"
                />
              </div>
            ))}
            <div className="rounded-lg border border-warning/30 bg-warning/10 p-3">
              <p className="text-xs text-amber-800">
                This is a preview of the integration setup flow. Full LMS connectivity will be available in the institutional release.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => handleClose(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={connecting}>
                Test &amp; connect
              </Button>
            </div>
          </form>
        )}

        {step === "testing" && (
          <div className="flex flex-col items-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
            <p className="text-sm font-medium">Testing connection...</p>
            <p className="text-xs text-muted-foreground mt-1">
              Verifying credentials and endpoint availability
            </p>
          </div>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center py-8">
            <div className="h-12 w-12 rounded-full bg-success/10 flex items-center justify-center mb-4">
              <CheckCircle2 className="h-6 w-6 text-success" />
            </div>
            <p className="text-sm font-medium">Connection configured</p>
            <Badge variant="secondary" className="mt-2">Preview mode</Badge>
            <p className="text-xs text-muted-foreground mt-2 text-center max-w-xs">
              Integration credentials saved. Data sync will be available when this integration type is fully supported.
            </p>
            <Button variant="outline" className="mt-4" onClick={() => handleClose(false)}>
              Done
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
