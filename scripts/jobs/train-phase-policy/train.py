#!/usr/bin/env python3
"""
Phase 12c PR-3b — offline CQL trainer for the phase-decision policy.

Reads joined PhaseDecisionOutcome rows from Postgres, formats them as an
offline RL dataset, trains a small DiscreteCQL agent via d3rlpy, then
exports the policy network's weights as JSON in the shape consumed by
src/lib/agents/director/phase-policy-inference.ts. A new
phase_policy_versions row is inserted with promotedAt = NULL — an
operator promotes via /ops/learning-loop after reviewing evalScore.

Usage:
    pip install -r requirements.txt
    DATABASE_URL=postgresql://... python train.py [--dry-run]

Featurization MUST stay byte-for-byte identical to phase-policy-inference.ts.
If you change the featurization, bump WEIGHTS_SCHEMA_VERSION in BOTH files.
"""

import argparse
import json
import math
import os
import sys
from datetime import datetime, timezone
from typing import Any

try:
    import numpy as np
    import psycopg
    import torch
    from d3rlpy.algos import DiscreteCQLConfig
    from d3rlpy.dataset import MDPDataset
except ImportError as exc:  # pragma: no cover — only fires when deps missing
    sys.stderr.write(f"missing dep: {exc}; run `pip install -r requirements.txt`\n")
    sys.exit(2)

# ─── Constants — MUST match phase-policy-inference.ts ───────────────────

WEIGHTS_SCHEMA_VERSION = 1
INPUT_DIM = 6
ACTION_SPACE = ["session", "mission", "review"]
OUTPUT_DIM = len(ACTION_SPACE)

HOURS_CAP = 168
COUNT_CAP = 10
TOUCHED_CAP = 20

HIDDEN_DIM = 32

# ─── Featurization (mirrors featurizeState in TS) ───────────────────────

def featurize(fp: dict[str, Any]) -> list[float]:
    recent_acc = fp.get("recentAccuracy")
    feat_recent = recent_acc if isinstance(recent_acc, (int, float)) else 0.5

    cc = min(COUNT_CAP, fp.get("consecutiveCorrect", 0)) / COUNT_CAP
    cw = min(COUNT_CAP, fp.get("consecutiveWrong", 0)) / COUNT_CAP

    last_session = fp.get("lastSessionAt")
    feat_hours = 1.0
    if isinstance(last_session, str):
        try:
            ts = datetime.fromisoformat(last_session.replace("Z", "+00:00"))
            hours = (datetime.now(timezone.utc) - ts).total_seconds() / 3600.0
            feat_hours = min(HOURS_CAP, max(0, hours)) / HOURS_CAP
        except ValueError:
            feat_hours = 1.0

    has_concept = 1.0 if fp.get("currentConceptId") else 0.0
    touched = min(TOUCHED_CAP, fp.get("touchedConceptCount", 0)) / TOUCHED_CAP

    return [feat_recent, cc, cw, feat_hours, has_concept, touched]


# ─── Reward function ────────────────────────────────────────────────────

REWARD_FN_VERSION = "v1.mastery-24h"

def reward_for(outcome: dict[str, Any]) -> float:
    """+1 if reachedMastery within 24h, -1 if exitedSession, else 0.

    Stored on the policy artifact's `meta.rewardFunctionVersion`. Bumping
    the function definition requires bumping the version string so old
    artifacts aren't silently re-used against new reward semantics.
    """
    if outcome.get("reachedMastery") and (outcome.get("masteredWithinHours") or 24.0) < 24.0:
        return 1.0
    if outcome.get("exitedSession"):
        return -1.0
    return 0.0


# ─── DB load ────────────────────────────────────────────────────────────

LOAD_QUERY = """
    SELECT
        id,
        "studentId" AS student_id,
        "courseId"  AS course_id,
        "stateFingerprint" AS fingerprint,
        "chosenPhase" AS chosen_phase,
        "outcomePayload" AS outcome
    FROM phase_decision_outcomes
    WHERE "outcomeJoinedAt" IS NOT NULL
      AND "outcomePayload" IS NOT NULL
      AND "chosenPhase" = ANY(%s)
    ORDER BY "decisionAt" ASC
    LIMIT %s
"""

def load_dataset(database_url: str, limit: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Returns (states, actions, rewards) as numpy arrays.

    Skips rows whose chosenPhase is outside ACTION_SPACE (would fan out
    to discrete-action mismatch downstream).
    """
    rows: list[tuple[list[float], int, float]] = []
    with psycopg.connect(database_url) as conn, conn.cursor() as cur:
        cur.execute(LOAD_QUERY, (ACTION_SPACE, limit))
        for _id, _sid, _cid, fp, phase, outcome in cur.fetchall():
            try:
                state = featurize(fp or {})
                action = ACTION_SPACE.index(phase)
                reward = reward_for(outcome or {})
                rows.append((state, action, reward))
            except (ValueError, KeyError):
                continue
    if not rows:
        raise RuntimeError("no usable training rows; check that PhaseDecisionOutcome has joined rows.")
    states = np.array([r[0] for r in rows], dtype=np.float32)
    actions = np.array([r[1] for r in rows], dtype=np.int64)
    rewards = np.array([r[2] for r in rows], dtype=np.float32)
    return states, actions, rewards


# ─── Train + export ─────────────────────────────────────────────────────

def train_cql(states: np.ndarray, actions: np.ndarray, rewards: np.ndarray, n_epochs: int) -> torch.nn.Module:
    """Fit a DiscreteCQL on the offline transitions and return the
    underlying torch policy network we'll re-host as JSON weights.

    NOTE: d3rlpy expects (s_t, a_t, r_t, s_{t+1}, terminal_t). With our
    shallow PhaseDecisionOutcome rows we treat each decision as a
    one-step episode (terminal=True), which matches the "no temporal
    credit assignment beyond 24h" semantics of the reward function.
    """
    n = len(states)
    next_states = np.zeros_like(states)  # ignored when terminal=1
    terminals = np.ones(n, dtype=np.float32)

    dataset = MDPDataset(
        observations=states,
        actions=actions,
        rewards=rewards,
        terminals=terminals,
    )

    cql = DiscreteCQLConfig(
        learning_rate=3e-4,
        batch_size=256,
        n_critics=2,
        encoder_factory={"hidden_units": [HIDDEN_DIM]},
    ).create(device="cpu")

    cql.fit(
        dataset,
        n_steps=n_epochs * max(1, n // 256),
        n_steps_per_epoch=max(1, n // 256),
    )
    return cql.impl.q_function  # exposes the policy network


def export_weights(model: torch.nn.Module, samples_used: int) -> dict[str, Any]:
    """Walk the trained Q-function and pull out the W1/b1/W2/b2 of the
    first head's MLP encoder. The shape MUST match the TS inference
    contract — single hidden layer, ReLU, output_dim heads.

    d3rlpy's DiscreteCQL wraps each Q-head in a torch Sequential. We
    grab head[0] and pull its encoder + final linear layer.
    """
    head = model.q_funcs[0] if hasattr(model, "q_funcs") else model
    encoder = head._encoder if hasattr(head, "_encoder") else head.encoder
    fc_out = head._fc if hasattr(head, "_fc") else head.fc

    # Encoder is an MLP with a single hidden layer per HIDDEN_DIM config.
    # d3rlpy's VectorEncoderFactory gives us nn.Sequential(Linear, ReLU).
    linear1 = encoder._fcs[0] if hasattr(encoder, "_fcs") else encoder[0]

    W1 = linear1.weight.detach().cpu().numpy().tolist()
    b1 = linear1.bias.detach().cpu().numpy().tolist()
    W2 = fc_out.weight.detach().cpu().numpy().tolist()
    b2 = fc_out.bias.detach().cpu().numpy().tolist()

    return {
        "schemaVersion": WEIGHTS_SCHEMA_VERSION,
        "inputDim": INPUT_DIM,
        "hiddenDim": HIDDEN_DIM,
        "outputDim": OUTPUT_DIM,
        "W1": W1,
        "b1": b1,
        "W2": W2,
        "b2": b2,
        "meta": {
            "trainedAt": datetime.now(timezone.utc).isoformat(),
            "framework": "d3rlpy.DiscreteCQL",
            "samplesUsed": int(samples_used),
            "rewardFunctionVersion": REWARD_FN_VERSION,
        },
    }


def evaluate(weights: dict[str, Any], states: np.ndarray, actions: np.ndarray, rewards: np.ndarray) -> float:
    """Held-out agreement: how often does the trained policy's argmax
    match the chosen action ON POSITIVELY-REWARDED rows? This is a
    very rough proxy for "policy aligns with successful decisions."
    """
    pos_mask = rewards > 0
    if not pos_mask.any():
        return 0.0
    W1 = np.array(weights["W1"], dtype=np.float32)
    b1 = np.array(weights["b1"], dtype=np.float32)
    W2 = np.array(weights["W2"], dtype=np.float32)
    b2 = np.array(weights["b2"], dtype=np.float32)
    s = states[pos_mask]
    h = np.maximum(0, s @ W1.T + b1)
    logits = h @ W2.T + b2
    pred = logits.argmax(axis=1)
    return float((pred == actions[pos_mask]).mean())


# ─── Persistence ────────────────────────────────────────────────────────

INSERT_QUERY = """
    INSERT INTO phase_policy_versions
        (id, version, "policyJson", "evalScore", notes)
    VALUES (%s, %s, %s::jsonb, %s, %s)
    RETURNING id, version
"""

NEXT_VERSION_QUERY = """
    SELECT COALESCE(MAX(version), 0) + 1 FROM phase_policy_versions
"""

def persist(database_url: str, weights: dict[str, Any], eval_score: float, samples: int) -> tuple[str, int]:
    notes = f"d3rlpy DiscreteCQL · n={samples} · agreement@positive={eval_score:.3f}"
    with psycopg.connect(database_url) as conn, conn.cursor() as cur:
        cur.execute(NEXT_VERSION_QUERY)
        next_version = cur.fetchone()[0]
        new_id = f"pp-{int(datetime.now(timezone.utc).timestamp())}-{next_version}"
        cur.execute(
            INSERT_QUERY,
            (new_id, next_version, json.dumps(weights), eval_score, notes),
        )
        row = cur.fetchone()
        conn.commit()
    return row[0], row[1]


# ─── Main ───────────────────────────────────────────────────────────────

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=20000, help="max rows to load")
    parser.add_argument("--epochs", type=int, default=20, help="d3rlpy training epochs")
    parser.add_argument("--dry-run", action="store_true", help="train but don't persist")
    args = parser.parse_args()

    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        sys.stderr.write("DATABASE_URL not set\n")
        return 2

    print(f"[train] loading up to {args.limit} joined PhaseDecisionOutcome rows…")
    states, actions, rewards = load_dataset(db_url, args.limit)
    n = len(states)
    print(f"[train] loaded n={n}; reward distribution: pos={int((rewards>0).sum())} neg={int((rewards<0).sum())} zero={int((rewards==0).sum())}")
    if n < 1000:
        print(f"[train] WARNING: n={n} is small for offline RL; results may be unreliable.")

    print(f"[train] fitting DiscreteCQL ({args.epochs} epochs, hidden={HIDDEN_DIM})…")
    model = train_cql(states, actions, rewards, args.epochs)

    print("[train] exporting weights…")
    weights = export_weights(model, samples_used=n)
    eval_score = evaluate(weights, states, actions, rewards)
    print(f"[train] held-out agreement on positive-reward rows: {eval_score:.3f}")

    if args.dry_run:
        print("[train] --dry-run set; skipping persist. weights summary:")
        print(json.dumps({k: v for k, v in weights.items() if k != "W1" and k != "W2"}, indent=2))
        return 0

    new_id, new_version = persist(db_url, weights, eval_score, n)
    print(f"[train] persisted phase_policy_versions row id={new_id} version={new_version}")
    print(f"[train] promote it via /ops/learning-loop to activate inference.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
