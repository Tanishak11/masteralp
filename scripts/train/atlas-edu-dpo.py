#!/usr/bin/env python3
"""
Phase 20 — Atlas-Edu-LM DPO pipeline (placeholder).

Reads a paired-preferences JSONL where each line is
    {"prompt": [...messages], "chosen": "...", "rejected": "..."}
and runs DPO on top of an SFT checkpoint produced by `atlas-edu-sft.py`.

Phase 20 V1 SHIPS this script but does NOT ship the rejection harvester
that produces the paired JSONL. The harvester (which reads verifier-fail
traces from `agent_training_traces` and pairs them with verifier-pass
traces on the same input shape) lands in Phase 20b. Until then, this
script will run against an empty pairs file and produce a trained
checkpoint that is identical to its SFT input — useful only as a smoke
test that the toolchain is wired correctly.

Usage:
    python atlas-edu-dpo.py \\
        --sft_checkpoint /path/to/atlas-edu-v1-sft \\
        --pairs /path/to/dpo_pairs.jsonl \\
        --output /path/to/checkpoints/atlas-edu-v1-dpo
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Atlas-Edu-LM DPO trainer")
    p.add_argument("--sft_checkpoint", required=True, help="SFT-trained model dir")
    p.add_argument("--pairs", required=True, help="Path to DPO pairs JSONL")
    p.add_argument("--output", required=True, help="Output dir for DPO checkpoint")
    p.add_argument(
        "--max_seq_length",
        type=int,
        default=4096,
        help="Truncation length",
    )
    p.add_argument(
        "--epochs",
        type=int,
        default=1,
        help="DPO is conventionally a single pass over the pairs file",
    )
    p.add_argument(
        "--beta",
        type=float,
        default=0.1,
        help="DPO beta (KL constraint strength)",
    )
    p.add_argument(
        "--learning_rate",
        type=float,
        default=5e-6,
        help="DPO LR is 1–2 orders of magnitude lower than SFT",
    )
    return p.parse_args()


def count_lines(path: Path) -> int:
    return sum(1 for _ in path.open("rb"))


def main() -> None:
    args = parse_args()
    pairs_path = Path(args.pairs)
    if not pairs_path.exists():
        print(f"[atlas-edu-dpo] pairs file not found: {pairs_path}", file=sys.stderr)
        sys.exit(2)

    n_pairs = count_lines(pairs_path)
    print(f"[atlas-edu-dpo] pairs: {pairs_path} · {n_pairs} examples")
    if n_pairs == 0:
        print(
            "[atlas-edu-dpo] pairs file is empty — skipping DPO. "
            "(Phase 20b ships the rejection harvester that populates this.)",
            file=sys.stderr,
        )
        sys.exit(0)

    output_dir = Path(args.output)
    output_dir.mkdir(parents=True, exist_ok=True)

    from datasets import Dataset  # type: ignore[import-not-found]
    from trl import DPOTrainer, DPOConfig  # type: ignore[import-not-found]
    from transformers import AutoModelForCausalLM, AutoTokenizer  # type: ignore[import-not-found]

    rows = []
    with pairs_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            rows.append(json.loads(line))
    train_ds = Dataset.from_list(rows)

    model = AutoModelForCausalLM.from_pretrained(
        args.sft_checkpoint, torch_dtype="bfloat16"
    )
    tokenizer = AutoTokenizer.from_pretrained(args.sft_checkpoint)
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token_id = tokenizer.eos_token_id

    config = DPOConfig(
        output_dir=str(output_dir),
        num_train_epochs=args.epochs,
        per_device_train_batch_size=2,
        gradient_accumulation_steps=8,
        learning_rate=args.learning_rate,
        beta=args.beta,
        max_length=args.max_seq_length,
        lr_scheduler_type="cosine",
        bf16=True,
        logging_steps=20,
        save_strategy="epoch",
    )

    trainer = DPOTrainer(
        model=model,
        ref_model=None,
        tokenizer=tokenizer,
        args=config,
        train_dataset=train_ds,
    )

    print("[atlas-edu-dpo] starting DPO training")
    trainer.train()

    print(f"[atlas-edu-dpo] saving → {output_dir}")
    trainer.model.save_pretrained(str(output_dir))
    tokenizer.save_pretrained(str(output_dir))

    print("[atlas-edu-dpo] done")


if __name__ == "__main__":
    main()
