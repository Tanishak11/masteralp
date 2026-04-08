"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Loader2, Save, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";

interface Policy {
  retakesEnabled: boolean;
  retakeLimit: number;
  retakeWindowDays: number | null;
  remediationRequired: boolean;
  pointsRecoveryEnabled: boolean;
  recoveryModel: string;
  recoveryCap: number | null;
  retakeEligibilityThreshold: number | null;
  aiQuestionGenEnabled: boolean;
  professorApprovalRequired: boolean;
  questionSourceMode: string;
  sameObjectiveRequired: boolean;
  sameDifficultyRequired: boolean;
  reviewOnly: boolean;
}

const defaultPolicy: Policy = {
  retakesEnabled: false,
  retakeLimit: 1,
  retakeWindowDays: null,
  remediationRequired: false,
  pointsRecoveryEnabled: false,
  recoveryModel: "WEIGHTED_AVERAGE",
  recoveryCap: null,
  retakeEligibilityThreshold: null,
  aiQuestionGenEnabled: false,
  professorApprovalRequired: true,
  questionSourceMode: "BANK_ONLY",
  sameObjectiveRequired: true,
  sameDifficultyRequired: true,
  reviewOnly: false,
};

export default function PolicyPage() {
  const { courseId, assessmentId } = useParams<{ courseId: string; assessmentId: string }>();
  const [policy, setPolicy] = useState<Policy>(defaultPolicy);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/courses/${courseId}/assessments/${assessmentId}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        const p = data.assessment?.policy || data.policy;
        if (p) {
          setPolicy({ ...defaultPolicy, ...p });
        }
      })
      .catch((err) => {
        console.error("Failed to load policy:", err);
      })
      .finally(() => setLoading(false));
  }, [courseId, assessmentId]);

  function update<K extends keyof Policy>(field: K, value: Policy[K]) {
    setPolicy((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/assessments/${assessmentId}/policy`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(policy),
        }
      );
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success("Policy saved");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to save";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link
          href={`/professor/courses/${courseId}/assessments/${assessmentId}`}
          className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1 mb-3"
        >
          <ArrowLeft className="h-3 w-3" />
          Back to assessment
        </Link>
        <h2 className="text-lg font-semibold">Assessment Policy</h2>
        <p className="text-sm text-muted-foreground">
          Configure retake, remediation, and score recovery rules for this assessment.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Retake Settings</CardTitle>
          <CardDescription>
            Control whether students can retake this assessment and under what conditions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between">
            <Label htmlFor="retakesEnabled">Allow retakes</Label>
            <Switch
              id="retakesEnabled"
              checked={policy.retakesEnabled}
              onCheckedChange={(v) => update("retakesEnabled", v)}
            />
          </div>
          {policy.retakesEnabled && (
            <>
              <Separator />
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="retakeLimit">Retake limit</Label>
                    <Input
                      id="retakeLimit"
                      type="number"
                      min={1}
                      max={5}
                      value={policy.retakeLimit}
                      onChange={(e) => update("retakeLimit", parseInt(e.target.value) || 1)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="retakeWindow">Window (days)</Label>
                    <Input
                      id="retakeWindow"
                      type="number"
                      min={1}
                      placeholder="No limit"
                      value={policy.retakeWindowDays ?? ""}
                      onChange={(e) =>
                        update("retakeWindowDays", e.target.value ? parseInt(e.target.value) : null)
                      }
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="threshold">Eligibility threshold (%)</Label>
                  <p className="text-xs text-muted-foreground">
                    Only students scoring below this threshold can request retakes.
                  </p>
                  <Input
                    id="threshold"
                    type="number"
                    min={0}
                    max={100}
                    placeholder="e.g. 70"
                    value={policy.retakeEligibilityThreshold ?? ""}
                    onChange={(e) =>
                      update("retakeEligibilityThreshold", e.target.value ? parseInt(e.target.value) : null)
                    }
                  />
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {policy.retakesEnabled && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Remediation Requirements</CardTitle>
            <CardDescription>
              Require students to complete a study plan before retaking.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="remediationRequired">Require remediation</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Students must review their weak areas before a retake is available.
                </p>
              </div>
              <Switch
                id="remediationRequired"
                checked={policy.remediationRequired}
                onCheckedChange={(v) => update("remediationRequired", v)}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {policy.retakesEnabled && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Score Recovery</CardTitle>
            <CardDescription>
              How the retake score is combined with the original score.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between">
              <Label htmlFor="recoveryEnabled">Enable points recovery</Label>
              <Switch
                id="recoveryEnabled"
                checked={policy.pointsRecoveryEnabled}
                onCheckedChange={(v) => update("pointsRecoveryEnabled", v)}
              />
            </div>
            {policy.pointsRecoveryEnabled && (
              <>
                <Separator />
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Recovery model</Label>
                    <Select
                      value={policy.recoveryModel}
                      onValueChange={(v) => v && update("recoveryModel", v)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="FULL_REPLACE">Full replace</SelectItem>
                        <SelectItem value="BEST_SCORE">Best score</SelectItem>
                        <SelectItem value="WEIGHTED_AVERAGE">Weighted average (40/60)</SelectItem>
                        <SelectItem value="PARTIAL_CREDIT">Partial credit (50% of improvement)</SelectItem>
                        <SelectItem value="CAPPED_IMPROVEMENT">Capped improvement</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {policy.recoveryModel === "CAPPED_IMPROVEMENT" && (
                    <div className="space-y-2">
                      <Label htmlFor="recoveryCap">Recovery cap (%)</Label>
                      <Input
                        id="recoveryCap"
                        type="number"
                        min={0}
                        max={100}
                        placeholder="e.g. 85"
                        value={policy.recoveryCap ?? ""}
                        onChange={(e) =>
                          update("recoveryCap", e.target.value ? parseInt(e.target.value) : null)
                        }
                      />
                    </div>
                  )}
                </div>
              </>
            )}
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="reviewOnly">Review only (no score change)</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Students can retake for practice but scores are not recorded.
                </p>
              </div>
              <Switch
                id="reviewOnly"
                checked={policy.reviewOnly}
                onCheckedChange={(v) => update("reviewOnly", v)}
              />
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Question Generation</CardTitle>
          <CardDescription>
            Control how retake questions are sourced and whether AI generation is used.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between">
            <Label htmlFor="aiEnabled">AI question generation</Label>
            <Switch
              id="aiEnabled"
              checked={policy.aiQuestionGenEnabled}
              onCheckedChange={(v) => update("aiQuestionGenEnabled", v)}
            />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="profApproval">Require professor approval</Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                Professor must approve retakes before students can take them.
              </p>
            </div>
            <Switch
              id="profApproval"
              checked={policy.professorApprovalRequired}
              onCheckedChange={(v) => update("professorApprovalRequired", v)}
            />
          </div>
          <Separator />
          <div className="space-y-2">
            <Label>Question source</Label>
            <Select
              value={policy.questionSourceMode}
              onValueChange={(v) => v && update("questionSourceMode", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="BANK_ONLY">Question bank only</SelectItem>
                <SelectItem value="AI_ONLY">AI generated only</SelectItem>
                <SelectItem value="HYBRID">Hybrid (bank + AI)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="sameObjective">Same learning objectives</Label>
            <Switch
              id="sameObjective"
              checked={policy.sameObjectiveRequired}
              onCheckedChange={(v) => update("sameObjectiveRequired", v)}
            />
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="sameDifficulty">Same difficulty level</Label>
            <Switch
              id="sameDifficulty"
              checked={policy.sameDifficultyRequired}
              onCheckedChange={(v) => update("sameDifficultyRequired", v)}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end pb-8">
        <Button onClick={handleSave} disabled={saving} className="min-w-[140px]">
          {saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Save changes
        </Button>
      </div>
    </div>
  );
}
