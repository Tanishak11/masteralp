# Phase 12c PR-3b — phase-policy trainer

Offline CQL trainer that turns joined `phase_decision_outcomes` rows
into a small phase-decision policy and exports it as JSON weights for
`src/lib/agents/director/phase-policy-inference.ts`.

## When to run

Once production has accumulated **≥10K joined PhaseDecisionOutcome rows**.
With ~50 active students × ~10 decisions/day, that's roughly three weeks
post-launch. Trying to train earlier produces a noisy policy that won't
beat the Tactician.

Check the count via the dashboard's "Decisions · 7d" stat card or:

```sql
SELECT COUNT(*)
FROM phase_decision_outcomes
WHERE "outcomeJoinedAt" IS NOT NULL;
```

## How to run

```bash
cd scripts/jobs/train-phase-policy
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
DATABASE_URL=postgresql://... python train.py --dry-run    # sanity
DATABASE_URL=postgresql://... python train.py              # writes a row
```

Then promote the new version via `/ops/learning-loop` after reviewing
the `evalScore` column. Promotion activates the inference path at the
next `getDirectorPlan` call (cache TTL ≤ 60s).

## Cadence

Re-train weekly (manually for now, or schedule a GitHub Actions workflow
on Sundays after the eval cron fires). Each retrain is a new row with
the next version number; the operator promotes when ready.

## Featurization contract

The Python featurizer in `train.py` (`featurize()`) MUST stay byte-for-
byte identical to the TS featurizer in
`src/lib/agents/director/phase-policy-inference.ts` (`featurizeState()`).
If you change either, bump `WEIGHTS_SCHEMA_VERSION` in BOTH places —
the TS loader rejects rows whose `schemaVersion` mismatches, so old
artifacts never silently apply against new state vectors.

## Reward function

```
+1   reachedMastery && masteredWithinHours < 24
-1   exitedSession
 0   else
```

Stored on the artifact's `meta.rewardFunctionVersion`. Bumping the
function definition requires bumping the version string so old
artifacts aren't silently re-used against new reward semantics.

## Architecture

- 6-dim state input (recentAccuracy, consecutiveCorrect/wrong scaled,
  hours-since-last-session, has-current-concept, touchedConceptCount).
- Single hidden layer of 32 ReLU units.
- 3-action output (`session` | `mission` | `review`).
- Trained with `d3rlpy.DiscreteCQL` (conservative Q-learning, no
  exploration in production).

The shape is intentionally small — a few hundred parameters total —
so JSON weights stay under 10 KB and the TS forward pass runs in
microseconds on the request hot path.

## Operational risks

- Each `phase_decision_outcomes` row is treated as a one-step episode
  (terminal=True). This matches the reward-function's 24h horizon but
  loses temporal credit assignment beyond that. If we want "did the
  student finish the course?" as a terminal signal, layer that in via
  a separate batch trainer.
- The eval is "agreement@positive" — how often the trained policy
  picks the same action as the human-deployed Tactician on
  positively-rewarded decisions. This is a coarse alignment metric,
  not a regret bound. Pair with the dashboard's override-rate +
  before/after mastery rate to detect promotion regressions.
- Promotion is human-gated — the dashboard surfaces the eval score and
  lets you compare against the active version. There is no automatic
  "promote on score-beats-baseline" — keep promotions in human review
  until the trainer's calibration is well-validated.
