# Atlas-Edu-LM training (Phase 20, out-of-band)

These scripts run **on a GPU box, not in CI**. The repo doesn't depend on
`unsloth`, `trl`, or `transformers` — they're heavy and would balloon the
deploy. Install them on the training host only.

## Hardware

- Recommended: **1× NVIDIA H100 80GB** (or A100 80GB for ~2× wall-clock).
- 7B QLoRA fits in ~24 GB; bf16 SFT-merge fits in ~64 GB.
- 30k-trace SFT run on Qwen 7B: ~6h wall on H100.

## Setup (on the GPU box)

```bash
python -m venv .venv && source .venv/bin/activate
pip install --upgrade pip
pip install unsloth trl peft transformers datasets bitsandbytes
# Optional: WANDB_PROJECT=atlas-edu pip install wandb
```

## Workflow

1. **Capture traces.** On the live system, set `ATLAS_EDU_TRACE_CAPTURE=1`
   and let the council run for a while. Watch volume at
   `GET /api/ops/atlas-edu/dataset-stats` until ≥200 traces per agent
   accumulate (the train gate).
2. **Build the dataset.** Hit
   `POST /api/admin/atlas-edu/build-dataset` with `{ agentIds, splits }`
   to emit a JSONL file under `tmp/atlas-edu-datasets/<ts>.jsonl`. Copy
   to the GPU box.
3. **Run SFT.**
   ```bash
   python scripts/train/atlas-edu-sft.py \
       --dataset /scratch/atlas-edu/2026-04-29.jsonl \
       --output  /scratch/checkpoints/atlas-edu-v1-sft \
       --hub_repo myorg/atlas-edu-v1-sft   # optional
   ```
4. **(Phase 20b) Run DPO** — only after the rejection harvester lands and
   produces a non-empty pairs file:
   ```bash
   python scripts/train/atlas-edu-dpo.py \
       --sft_checkpoint /scratch/checkpoints/atlas-edu-v1-sft \
       --pairs          /scratch/atlas-edu/dpo_pairs.jsonl \
       --output         /scratch/checkpoints/atlas-edu-v1-dpo
   ```
5. **Stand up Modal serving.** Ship the merged weights to a Modal vLLM
   image (separate `atlas-edu-serving` repo / `serving/` directory in
   20b), set `MODAL_API_KEY` + `MODAL_ATLAS_EDU_ENDPOINT` in Vercel.
6. **Register the version.**
   ```bash
   curl -X POST $ATLAS_BASE/api/admin/atlas-edu/model-versions \
       -H 'Content-Type: application/json' \
       -d '{
         "name": "atlas-edu-v1",
         "baseModel": "qwen-2.5-7b",
         "trainingDataset": { "totalExamples": 30412, "from": "...", "to": "..." }
       }'
   ```
7. **Run shadow eval.**
   ```bash
   curl -X POST $ATLAS_BASE/api/admin/atlas-edu/shadow-eval \
       -H 'Content-Type: application/json' \
       -d '{ "modelVersionId": "<id>" }'
   ```
   Watch parity at `/ops/atlas-edu/shadow-evals`. Promote with
   `PATCH /api/admin/atlas-edu/model-versions/<id>` `{ "action": "promote" }`
   only after parity ≥95% on every agent.

## Notes

- The dataset-builder JSONL is OpenAI fine-tune format with `tool_calls`
  and `tool` role messages preserved. `apply_chat_template` on the Qwen
  tokenizer handles tool-call serialization correctly.
- Push merged weights to a **private** HF Hub repo. The training data is
  derived from student interactions and must not be public.
- 20b ships the production routing flip; until then the distilled model
  serves zero traffic — V1 is shadow-only.
