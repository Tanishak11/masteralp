#!/usr/bin/env python3
"""
Phase 20 — Atlas-Edu-LM SFT pipeline.

Reads JSONL produced by `src/lib/services/atlas-edu/dataset-builder.ts`,
fine-tunes Qwen 2.5 7B Instruct via unsloth + QLoRA, exports merged
weights, and (optionally) pushes to a private HF Hub repo.

This script runs OUT-OF-BAND on a GPU box — not in CI. Recommended:
1× H100 80GB, ~6h wall-clock for a 30k-trace SFT run on Qwen 7B.

Usage:
    python atlas-edu-sft.py \\
        --dataset /path/to/2026-04-29.jsonl \\
        --output /path/to/checkpoints/atlas-edu-v1-sft \\
        --hub_repo myorg/atlas-edu-v1   # optional

Install deps on the GPU box (NOT in repo CI):
    pip install unsloth trl peft transformers datasets bitsandbytes
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Atlas-Edu-LM SFT trainer")
    p.add_argument("--dataset", required=True, help="Path to JSONL dataset")
    p.add_argument(
        "--output",
        required=True,
        help="Output directory for merged checkpoint",
    )
    p.add_argument(
        "--base_model",
        default="Qwen/Qwen2.5-7B-Instruct",
        help="HF Hub model id of the base",
    )
    p.add_argument(
        "--max_seq_length",
        type=int,
        default=4096,
        help="Truncation length for training samples",
    )
    p.add_argument(
        "--lora_r",
        type=int,
        default=64,
        help="LoRA rank — bump for richer adapters at cost of VRAM",
    )
    p.add_argument(
        "--epochs",
        type=int,
        default=3,
        help="Total training epochs over the dataset",
    )
    p.add_argument(
        "--batch_size",
        type=int,
        default=2,
        help="Per-device train batch size; effective batch = batch_size * grad_accum",
    )
    p.add_argument(
        "--grad_accum",
        type=int,
        default=8,
        help="Gradient-accumulation steps",
    )
    p.add_argument(
        "--learning_rate",
        type=float,
        default=2e-4,
        help="Peak LR (cosine schedule with 3% warmup)",
    )
    p.add_argument(
        "--hub_repo",
        default=None,
        help="Optional HF Hub repo id to push merged weights to",
    )
    return p.parse_args()


def count_lines(path: Path) -> int:
    return sum(1 for _ in path.open("rb"))


def load_dataset_jsonl(path: Path):
    """Load the dataset-builder JSONL into a HF datasets.Dataset."""
    from datasets import Dataset  # noqa: WPS433  (deferred for fast --help)

    rows = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            rows.append(json.loads(line))
    return Dataset.from_list(rows)


def main() -> None:
    args = parse_args()
    dataset_path = Path(args.dataset)
    if not dataset_path.exists():
        print(f"[atlas-edu-sft] dataset not found: {dataset_path}", file=sys.stderr)
        sys.exit(2)
    n_examples = count_lines(dataset_path)
    print(f"[atlas-edu-sft] dataset: {dataset_path} · {n_examples} examples")

    output_dir = Path(args.output)
    output_dir.mkdir(parents=True, exist_ok=True)

    # Imports deferred: keep --help fast on a CPU box without unsloth installed.
    from unsloth import FastLanguageModel  # type: ignore[import-not-found]
    from trl import SFTTrainer, SFTConfig  # type: ignore[import-not-found]

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=args.base_model,
        max_seq_length=args.max_seq_length,
        load_in_4bit=True,
    )
    model = FastLanguageModel.get_peft_model(
        model,
        r=args.lora_r,
        lora_alpha=args.lora_r * 2,
        lora_dropout=0,
        target_modules=[
            "q_proj",
            "k_proj",
            "v_proj",
            "o_proj",
            "gate_proj",
            "up_proj",
            "down_proj",
        ],
        bias="none",
        use_gradient_checkpointing="unsloth",
    )

    train_ds = load_dataset_jsonl(dataset_path)

    def format_example(row: dict) -> dict:
        # The dataset-builder JSONL is {messages: [...], tools?: [...]}.
        # `apply_chat_template` handles tool-call serialization for Qwen.
        text = tokenizer.apply_chat_template(
            row["messages"],
            tokenize=False,
            add_generation_prompt=False,
            tools=row.get("tools"),
        )
        return {"text": text}

    train_ds = train_ds.map(format_example, remove_columns=train_ds.column_names)

    sft_args = SFTConfig(
        output_dir=str(output_dir),
        num_train_epochs=args.epochs,
        per_device_train_batch_size=args.batch_size,
        gradient_accumulation_steps=args.grad_accum,
        learning_rate=args.learning_rate,
        lr_scheduler_type="cosine",
        warmup_ratio=0.03,
        logging_steps=20,
        save_strategy="epoch",
        bf16=True,
        max_seq_length=args.max_seq_length,
        report_to=os.environ.get("WANDB_PROJECT") and "wandb" or "none",
    )

    trainer = SFTTrainer(
        model=model,
        tokenizer=tokenizer,
        train_dataset=train_ds,
        args=sft_args,
    )

    print("[atlas-edu-sft] starting training")
    trainer.train()

    print(f"[atlas-edu-sft] saving merged weights → {output_dir}")
    model.save_pretrained_merged(str(output_dir), tokenizer, save_method="merged_16bit")

    if args.hub_repo:
        print(f"[atlas-edu-sft] pushing to hub: {args.hub_repo}")
        model.push_to_hub_merged(
            args.hub_repo,
            tokenizer,
            save_method="merged_16bit",
            private=True,
        )

    print("[atlas-edu-sft] done")


if __name__ == "__main__":
    main()
