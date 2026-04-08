"use client";

import { useState, useEffect, useMemo } from "react";
import { useSession } from "next-auth/react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Loader2,
  User,
  Bell,
  Brain,
  Shield,
  Check,
  Eye,
  EyeOff,
  Zap,
  Sparkles,
  Globe,
  Bot,
} from "lucide-react";

// ─── AI Provider / Model catalog (mirrored from server for the UI) ──────────

type AIProviderKey = "gemini" | "openai" | "anthropic" | "fallback";

interface AIModelOption {
  id: string;
  label: string;
  description: string;
  badge?: string;
}

interface AIProviderOption {
  id: AIProviderKey;
  label: string;
  description: string;
  icon: React.ReactNode;
  keyPlaceholder: string;
  models: AIModelOption[];
}

const AI_PROVIDERS: AIProviderOption[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    description: "Fast, multimodal AI from Google DeepMind",
    icon: <Globe className="h-4 w-4" />,
    keyPlaceholder: "AIza...",
    models: [
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash", description: "Fastest & most cost-effective", badge: "Popular" },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", description: "Best quality-to-cost ratio" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", description: "Most capable, best for complex tasks" },
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    description: "Thoughtful, nuanced AI with strong reasoning",
    icon: <Sparkles className="h-4 w-4" />,
    keyPlaceholder: "sk-ant-...",
    models: [
      { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4", description: "Best balance of speed & intelligence", badge: "Recommended" },
      { id: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku", description: "Fastest, great for quick tasks" },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    description: "GPT & reasoning models from OpenAI",
    icon: <Zap className="h-4 w-4" />,
    keyPlaceholder: "sk-proj-...",
    models: [
      { id: "gpt-4o-mini", label: "GPT-4o Mini", description: "Fast & affordable", badge: "Popular" },
      { id: "gpt-4o", label: "GPT-4o", description: "High intelligence, multimodal" },
      { id: "gpt-4.1", label: "GPT-4.1", description: "Latest flagship model" },
      { id: "gpt-4.1-mini", label: "GPT-4.1 Mini", description: "Compact & efficient" },
      { id: "o3-mini", label: "o3-mini", description: "Reasoning model, great for analysis" },
    ],
  },
  {
    id: "fallback",
    label: "Template-based",
    description: "No API key needed — uses built-in templates",
    icon: <Bot className="h-4 w-4" />,
    keyPlaceholder: "",
    models: [
      { id: "template", label: "Built-in Templates", description: "Works offline, no cost" },
    ],
  },
];

export default function ProfessorSettingsPage() {
  const { data: session, update } = useSession();
  const [saving, setSaving] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [name, setName] = useState(session?.user?.name ?? "");
  const [email] = useState(session?.user?.email ?? "");
  const [defaultConfidence, setDefaultConfidence] = useState("required");
  const [emailDigest, setEmailDigest] = useState("weekly");

  // AI configuration
  const [aiProvider, setAiProvider] = useState<AIProviderKey>("gemini");
  const [aiModel, setAiModel] = useState("gemini-2.0-flash");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [aiSaved, setAiSaved] = useState(false);

  const selectedProvider = useMemo(
    () => AI_PROVIDERS.find((p) => p.id === aiProvider)!,
    [aiProvider]
  );

  const needsApiKey = aiProvider !== "fallback";

  useEffect(() => {
    if (session?.user?.name) setName(session.user.name);
  }, [session?.user?.name]);

  useEffect(() => {
    fetch("/api/user/ai-config")
      .then((r) => r.json())
      .then((data: { provider?: string; model?: string; hasApiKey?: boolean }) => {
        if (data.provider && data.provider !== "fallback") {
          setAiProvider(data.provider as AIProviderKey);
          if (data.model) setAiModel(data.model);
          if (data.hasApiKey) setAiSaved(true);
        }
      })
      .catch(() => {});
  }, []);

  function handleProviderChange(value: string) {
    const key = value as AIProviderKey;
    setAiProvider(key);
    setAiSaved(false);
    const provider = AI_PROVIDERS.find((p) => p.id === key);
    if (provider) {
      setAiModel(provider.models[0].id);
    }
    setApiKey("");
    setShowKey(false);
  }

  function handleModelChange(value: string | null) {
    if (value) {
      setAiModel(value);
      setAiSaved(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) throw new Error("Failed");
      await update();
      toast.success("Profile updated");
    } catch {
      toast.error("Failed to update profile");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAiConfig() {
    if (needsApiKey && !apiKey.trim()) {
      toast.error("Please enter an API key for " + selectedProvider.label);
      return;
    }
    setSavingAi(true);
    try {
      const res = await fetch("/api/user/ai-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: aiProvider,
          model: aiModel,
          apiKey: needsApiKey ? apiKey.trim() : undefined,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      setAiSaved(true);
      toast.success("AI configuration saved");
    } catch {
      toast.error("Failed to save AI configuration");
    } finally {
      setSavingAi(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Settings"
        description="Account, notifications, and teaching preferences."
      />

      <div className="max-w-2xl space-y-6">
        {/* Profile */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <User className="h-4 w-4" />
              Profile
            </CardTitle>
            <CardDescription>Your account details visible to students.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Display name</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" value={email} disabled className="h-10 bg-muted/30" />
                </div>
              </div>
              <Button type="submit" size="sm" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                Save changes
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Assessment defaults */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Assessment defaults
            </CardTitle>
            <CardDescription>
              Default settings applied to new assessments you create.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Confidence input</Label>
              <Select value={defaultConfidence} onValueChange={(v) => setDefaultConfidence(v ?? "required")}>
                <SelectTrigger className="w-[280px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="required">Required on every question</SelectItem>
                  <SelectItem value="optional">Optional (students can skip)</SelectItem>
                  <SelectItem value="disabled">Disabled</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Confidence data powers misconception detection and adaptive study plans.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Notifications */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Bell className="h-4 w-4" />
              Notifications
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Digest frequency</Label>
              <Select value={emailDigest} onValueChange={(v) => setEmailDigest(v ?? "weekly")}>
                <SelectTrigger className="w-[280px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily summary</SelectItem>
                  <SelectItem value="weekly">Weekly summary</SelectItem>
                  <SelectItem value="off">Off</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Misconception alerts</p>
                <p className="text-xs text-muted-foreground">
                  Get notified when multiple students show misconceptions on the same concept.
                </p>
              </div>
              <Button variant="outline" size="sm" disabled>
                Enabled
              </Button>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">At-risk student alerts</p>
                <p className="text-xs text-muted-foreground">
                  Get notified when a student&apos;s average drops below 60%.
                </p>
              </div>
              <Button variant="outline" size="sm" disabled>
                Enabled
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* AI Configuration */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Brain className="h-4 w-4" />
              AI Configuration
            </CardTitle>
            <CardDescription>
              Choose the AI provider and model for study plans, practice questions, and explanations.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Provider selection as cards */}
            <div className="space-y-2">
              <Label>Provider</Label>
              <div className="grid grid-cols-2 gap-2">
                {AI_PROVIDERS.map((provider) => (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() => handleProviderChange(provider.id)}
                    className={`relative flex items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent/50 ${
                      aiProvider === provider.id
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                        : "border-border"
                    }`}
                  >
                    {aiProvider === provider.id && (
                      <div className="absolute top-2 right-2">
                        <Check className="h-3.5 w-3.5 text-primary" />
                      </div>
                    )}
                    <div className="mt-0.5 rounded-md border p-1.5 bg-background">
                      {provider.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium leading-tight">{provider.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                        {provider.description}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Model selection */}
            <div className="space-y-2">
              <Label>Model</Label>
              <Select value={aiModel} onValueChange={handleModelChange}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>{selectedProvider.label} Models</SelectLabel>
                    {selectedProvider.models.map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        <div className="flex items-center gap-2">
                          <span>{model.label}</span>
                          {model.badge && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                              {model.badge}
                            </Badge>
                          )}
                          <span className="text-muted-foreground text-xs ml-auto">
                            {model.description}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            {/* API Key input */}
            {needsApiKey && (
              <div className="space-y-2">
                <Label>{selectedProvider.label} API Key</Label>
                <div className="relative">
                  <Input
                    type={showKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => { setApiKey(e.target.value); setAiSaved(false); }}
                    placeholder={selectedProvider.keyPlaceholder}
                    className="h-10 font-mono text-sm pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors p-1"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Stored securely. Used only for generating study plan content, practice questions, and explanations.
                </p>
              </div>
            )}

            {/* Save button */}
            <div className="flex items-center gap-3">
              <Button
                size="sm"
                onClick={handleSaveAiConfig}
                disabled={savingAi || (needsApiKey && !apiKey.trim())}
              >
                {savingAi && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                {aiSaved ? (
                  <>
                    <Check className="mr-2 h-3.5 w-3.5" />
                    Saved
                  </>
                ) : (
                  "Save AI settings"
                )}
              </Button>
              {!needsApiKey && (
                <p className="text-xs text-muted-foreground">
                  Template-based mode works without any setup or cost.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
