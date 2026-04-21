# MasterAlp Pilot Scorecard

The metrics that define success for the **Fall 2026 CS 47 pilot** with Prof. Paravastu.

> Live numbers: [/admin/pilot-scorecard](/admin/pilot-scorecard) (admin only).
> Code: [src/lib/services/pilot-scorecard.ts](../src/lib/services/pilot-scorecard.ts).
> Plan context: [Phase 1 / Workstream 1D](../../.claude/plans/foamy-questing-torvalds.md).

The page is **live now** — it shows the structure and pre-pilot empty-state for any course. Once the pilot starts in August, the same page auto-populates with real numbers.

---

## Why these eight metrics

Three goals from the plan: **outcomes**, **engagement**, and **multi-course expansion**. Each metric maps to one or more:

| # | Metric | Goal |
|---|---|---|
| 1 | Weekly active students | Engagement |
| 2 | Study plan adoption | Engagement |
| 3 | Session completion rate | Engagement |
| 4 | Median mastery gain | Outcomes |
| 5 | Misconception resolution | Outcomes |
| 6 | Average graded score | Outcomes |
| 7 | Confidence calibration | Outcomes (MasterAlp-specific differentiator) |
| 8 | Student NPS | Outcomes + Expansion (testimonial fuel) |

We deliberately **don't track** vanity numbers (page views, signups, total questions answered) — they go up just by the pilot existing and prove nothing.

---

## Targets

These are the bars we agreed on at planning time. Editable in [pilot-scorecard.ts § TARGETS](../src/lib/services/pilot-scorecard.ts).

| Metric | Target | Why |
|---|---|---|
| Weekly active | **70%** of enrolled | Below this, MasterAlp isn't a habit |
| Study plan adoption | **60%** of enrolled | Adoption signal — students opt into the loop |
| Session completion | **75%** of started sessions | Sub-75% means the loop is too long or boring |
| Median mastery gain | **+15 pts** (0–100 scale) | Meaningful learning, not noise |
| Misconception resolution | **50%** of detected | MasterAlp's whole pitch — fix half of them or it doesn't work |
| Average graded score | **75%** | Lift from CS 47 baseline (TBD) by ~5–8 pts |
| Confidence calibration | **65%** well-calibrated responses | Calibration is *the* metric — confidence-aware grading is our wedge |
| Student NPS | **40** | Solid for an academic tool; below ~30 is a problem |

**On-track / at-risk / off-track thresholds:** ≥ target / ≥ 80% of target / < 80% of target. Hard-coded in the `judge()` helper.

---

## Baselines

We need historical CS 47 numbers from Prof. Paravastu before we can claim "MasterAlp lifted the average by X pts." Baselines live in [pilot-scorecard.ts § BASELINES](../src/lib/services/pilot-scorecard.ts) — hand-edited as data arrives.

**Asks for Prof. Paravastu (collect by July 2026):**

1. **Final course grade distribution** — last 2–3 cohorts of CS 47, ideally same instructor. → populates `averageFinalScore.baseline`.
2. **Most common misconceptions** — what concepts do students consistently get wrong, and what's the typical class-wide error rate? → informs whether 50% misconception resolution is the right target.
3. **Course completion rate** — % of enrolled students who finish the course (don't drop / withdraw). → potential 9th metric if attrition is a known problem.
4. **Typical study-time investment** — what does Prof. Paravastu *expect* students to spend per week? → contextualizes session counts.

If we get even 1 and 4 we're in good shape.

---

## How values are computed

| Metric | Source | Notes |
|---|---|---|
| Weekly active | `LearningEvent` distinct userId in last 7 days | Any event counts — taking an assessment, viewing material, completing a session |
| Study plan adoption | `StudyPlan WHERE status='ACTIVE'` distinct studentId | Adoption = at least one active plan |
| Session completion | `StudySession WHERE status='COMPLETED' / total started` over last 60 days | Window is rough proxy for "this semester" |
| Mastery gain | `TopicMastery` current `score` minus earliest `history[0].score` per student, then median across students | Falls through to `null` if no history snapshots exist |
| Misconception resolution | `ConceptMastery` rows where `hasMisconceptions=false` but `history` shows it was previously true | Best-effort approximation from history snapshots |
| Average graded score | `AssessmentAttempt.percentage` mean for `status='GRADED'` | Excludes ungraded / in-progress |
| Calibration | `CalibrationScore.wellCalibratedCount / totalResponses` averaged across students | Skips students with zero responses |
| NPS | Manual entry post-survey | No automation — see §"NPS plan" below |

**No-data status:** any metric returning `null` (e.g. zero history, zero attempts) renders as `—` with "No data yet" status. The page is meaningful pre-pilot — it just shows structure.

---

## NPS plan

End-of-semester (Dec 8–15, 2026) survey to all CS 47 enrolled students:

> "On a scale of 0–10, how likely are you to recommend MasterAlp to a friend taking this course?"

NPS = (% Promoters: 9–10) − (% Detractors: 0–6), scaled to 0–100 for the scorecard.

Delivery: in-app modal triggered when student visits dashboard during survey window, with email fallback for anyone who doesn't log in. Implementation deferred until ~Nov 2026 — adds nothing pre-pilot.

After the survey closes, paste the score into a one-off setter (TODO: simple admin form) so it appears on the scorecard for the Dec 20 case study.

---

## Pilot-success rubric

The plan exit criterion is **"Pilot scorecard hit on ≥4 of ~6 metrics"** (excluding NPS and one we expect to lag). Concretely we'll claim pilot success if **at least 5 of 8** are on-track or at-risk, and at least 2 are on-track. NPS is required for a public testimonial but not for internal "pilot worked."

Re-evaluate this rubric mid-pilot (Week 8, mid-October) if early signal is wildly off — and don't move the goalposts to declare victory.

---

## Adding a metric

1. Compute it in `computePilotScorecard()`.
2. Push a `MetricRow` into the returned `metrics` array (between existing entries; order = display order).
3. If it has a target, add to `TARGETS`. If it has a baseline source, add to `BASELINES` per course.
4. The page renders it automatically. No UI change needed.
