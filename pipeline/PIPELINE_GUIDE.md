# Quota-Resumable 350-Book Synthesis Pipeline Guide (v2 · ≥30% Fidelity)

This pipeline splits the synthesis of all **350 books** (each at **≥30% substantive character depth**) into atomic, checkpointed per-chapter JSON chunks (`content/books-data/<ID>/`), validates every completed book against strict **original-source fidelity gates** (zero fluff, zero unsolicited suggestions, explicit cross-stream parallels, neutral first-person awareness phrasing), and builds a responsive **static HTML site** in `site/`.

---

## Why This Survives Hourly Quota Interruptions

1. **Chunk-Level Atomic Checkpoints:** Each book splits into `meta.json` → `ch-01.json..ch-N.json` (chunks of 3) → `extras.json`. If your hourly quota stops mid-book, already-written chapters remain safely on disk.
2. **Automatic Reconciliation:** On resume, `workflow_batch.py` runs `python3 pipeline/validate_book.py --all`, detects existing files, and **only generates missing sections**.
3. **30% Depth Without Padding:** Standard books require **≥97,500 chars across 15 chapters**, concise scriptures **≥45,000 chars across 10 chapters**, and encyclopedic canons **≥150,000 chars across 18 chapters**—driven by real text, commentary debates, key terms, and cross-stream comparisons rather than filler.

---

## Commands & Resume Workflow

### 1. Check Live Progress & Next Priority Queue
```bash
python3 pipeline/status.py
```

### 2. Re-Validate All Existing Disk Data
```bash
python3 pipeline/validate_book.py --all
python3 pipeline/build_html.py
```

### 3. Run Next Batch Inside Antigravity (`run_workflow`)
- `ScriptPath`: `<repo>/pipeline/workflow_batch.py`
- `Args`: `{"batch_size": 1, "chapters_per_chunk": 3}`

*(Use `/goal` or `/schedule` to loop `workflow_batch.py` automatically across hourly quota resets until all books in `manifest.json` are verified.)*

---

## Rich-Text Formatting & Readability Standards

All synthesized chapters (existing and new) are rendered by `RichProse.tsx`, `TableRenderer.tsx`, and `ChartRenderer.tsx` in the web reader and MUST follow these rules:

1. **Emphasis Highlights (`==...==`):** Wrap 6–12 concise core definitions, insights, and warnings per chapter in `==...==` (never whole paragraphs).
2. **Enforced Bullets for Any List > 2 Items:** Whenever a sentence lists 3 or more items—including single-word lists (`diligent, clearly knowing, and mindful`), parenthetical term lists (`body (kāya), feelings (vedanā), mind (citta), and dhammas`), or colon-introduced parallel clauses (`operate on three levels: they twist ..., color ..., and harden into ...`)—format them as Markdown bullets (`- `) or numbered steps (`1. `) with nested indentation (`  - `) where helpful.
3. **No Redundant Summary Reference Tables:** Do NOT duplicate `keyTerms`, `crossStreamParallels`, and `keyTakeaway` into a generic `Chapter X Summary Reference` table. Include 1 non-redundant structured table per chapter (e.g., stages, matrix, or side-by-side comparison).
4. **Full Text of Exercises:** Whenever a chapter contains meditation, contemplative, yogic, tantric, or reflective practices, include complete step-by-step instructions in `exercises: [{ "title": "...", "fullText": "..." }]` (never reduce practices to a one-line summary).
5. **Retrofitting Existing Books:** Run `python3 pipeline/retrofit_rich_text.py` (idempotent) followed by `python3 pipeline/validate_book.py --all` and `python3 pipeline/export_web_data.py`.
