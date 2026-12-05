# Quota-Resumable 324-Book Synthesis Pipeline Guide (v2 · ≥30% Fidelity)

This pipeline splits the synthesis of all **324 books** (each at **≥30% substantive character depth**) into atomic, checkpointed per-chapter JSON chunks (`content/books-data/<ID>/`), validates every completed book against strict **original-source fidelity gates** (zero fluff, zero unsolicited suggestions, explicit cross-stream parallels, neutral first-person awareness phrasing), and builds a responsive **static HTML site** in `site/`.

---

## Why This Survives Hourly Quota Interruptions

1. **Chunk-Level Atomic Checkpoints:** Each book splits into `meta.json` → `ch-01.json..ch-N.json` (chunks of 3) → `extras.json`. If your hourly quota stops mid-book, already-written chapters remain safely on disk.
2. **Automatic Reconciliation:** On resume, `workflow_batch.py` runs `python3 pipeline/validate_book.py --all`, detects existing files, and **only generates missing sections**.
3. **30% Depth Without Padding:** Standard books require **≥97,500 chars across 15 chapters**, concise scriptures **≥45,000 chars across 10 chapters**, and encyclopedic canons **≥150,000 chars across 18 chapters**—driven by real text, commentary debates, key terms, and cross-stream comparisons rather than filler.

---

## Commands & Resume Workflow

### 1. Check Live Progress & Next Priority Queue
```bash
python3 /Users/rahulsharma/Documents/coding/myapps/getenlightened/pipeline/status.py
```

### 2. Re-Validate All Existing Disk Data
```bash
python3 /Users/rahulsharma/Documents/coding/myapps/getenlightened/pipeline/validate_book.py --all
python3 /Users/rahulsharma/Documents/coding/myapps/getenlightened/pipeline/build_html.py
```

### 3. Run Next Batch Inside Antigravity (`run_workflow`)
- `ScriptPath`: `/Users/rahulsharma/Documents/coding/myapps/getenlightened/pipeline/workflow_batch.py`
- `Args`: `{"batch_size": 1, "chapters_per_chunk": 3}`

*(Use `/goal` or `/schedule` to loop `workflow_batch.py` automatically across hourly quota resets until `324/324` are verified.)*
