"""Resumable Antigravity `run_workflow` script for synthesizing the 350-book canon at >=30% real original content.

Usage via `run_workflow`:
  ScriptPath="<repo>/pipeline/workflow_batch.py"
  Args={"batch_size": 1, "chapters_per_chunk": 3}

Strict Fidelity & Readability Rules:
  - Regenerate genuine, thorough content directly from the original book and its commentators (>=30% char depth).
  - Write in simple, everyday English with short, clear sentences (10-18 words) that read smoothly on the first read—avoid PhD-level jargon and long multi-clause sentences.
  - Explain original Sanskrit/Pāli/Greek/Tibetan terms in plain words right where they appear.
  - When the text describes meditation, contemplative, yogic, or tantric practices, include COMPLETE step-by-step details of the practice (posture, object of focus, exact sequence of mental/physical instructions, signs of progress, and obstacles/remedies) rather than just a high-level summary.
  - ZERO invented modern anecdotes, filler fluff, or pop-productivity analogies.
  - ZERO unsolicited daily-routine prescriptions/suggestions (practical design comes after canon synthesis).
  - Explicitly articulate cross-stream structural parallels/contrasts (Yoga, Tantra, Kashmir Shaivism, Buddhism, Stoicism).
  - Use neutral first-person awareness phrasing when articulating experiential consciousness states.
"""

import json
import math
import subprocess
from pathlib import Path

def _resolve_repo_root() -> Path:
    candidates: list[Path] = []
    if "__file__" in globals():
        candidates.append(Path(__file__).resolve().parent.parent)
    cwd = Path.cwd().resolve()
    candidates.extend([cwd, cwd / "getenlightened", *cwd.parents])
    for ws in WORKSPACES or ():
        wpath = Path(ws).resolve()
        candidates.extend([wpath, wpath / "getenlightened"])
    for cand in candidates:
        if (cand / "pipeline" / "manifest.json").exists():
            return cand
    raise FileNotFoundError(
        "Could not locate repository root containing pipeline/manifest.json"
    )


ROOT = _resolve_repo_root()
MANIFEST_PATH = ROOT / "pipeline" / "manifest.json"
STATE_PATH = ROOT / "pipeline" / "state.json"
CATALOG_PATH = ROOT / "pipeline" / "sources_catalog.json"
SOURCES_DIR = ROOT / "content" / "sources"
BOOKS_DATA = ROOT / "content" / "books-data"

batch_size = int((args or {}).get("batch_size", 1))
requested_ids = [str(x).upper() for x in (args or {}).get("target_ids", [])]
chapters_per_chunk = int((args or {}).get("chapters_per_chunk", 2))

phase("Reconcile Disk Checkpoints")
subprocess.run(
    ["python3", str(ROOT / "pipeline" / "validate_book.py"), "--all"], check=False
)

manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
state = json.loads(STATE_PATH.read_text(encoding="utf-8"))["books"]
catalog = (
    json.loads(CATALOG_PATH.read_text(encoding="utf-8")).get("books", {})
    if CATALOG_PATH.exists()
    else {}
)

if requested_ids:
    by_id = {b["id"]: b for b in manifest["books"]}
    targets = [by_id[bid] for bid in requested_ids if bid in by_id]
else:
    unfinished = [
        b for b in manifest["books"] if state[b["id"]]["status"] != "verified"
    ]
    unfinished.sort(
        key=lambda b: (
            0 if state[b["id"]]["status"] == "in_progress" else 1,
            b["priority_rank"],
        )
    )
    targets = unfinished[:batch_size]

if not targets:
    log(f"All {len(manifest['books'])} books are verified!")
else:
    log(f"Selected {len(targets)} book(s) for this batch: {[b['id'] for b in targets]}")


async def process_book(book: dict) -> dict:
    bid = book["id"]
    bdir = BOOKS_DATA / bid
    bdir.mkdir(parents=True, exist_ok=True)
    target_ch = book["target_chapters"]
    est_orig = book["estimated_orig_chars"]
    min_chars = book["min_target_chars"]

    sm_path = SOURCES_DIR / bid / "source_manifest.json"
    src_manifest = (
        json.loads(sm_path.read_text(encoding="utf-8")) if sm_path.exists() else None
    )
    cat_info = catalog.get(bid, {})
    src_mode = (src_manifest or {}).get(
        "sourceMode", cat_info.get("sourceMode", "memory_only")
    )
    src_chapters = {
        int(c["order"]): c for c in (src_manifest or {}).get("chapters", [])
    }
    has_web_text = bool(src_chapters)

    if has_web_text:
        mode_guidance = (
            f"GROUNDED WEB-SOURCE MODE (`web_source`): Original public-domain source slices live in `{SOURCES_DIR / bid}/orig-ch-XX.txt`.\n"
            "Chapter structure from source_manifest.json:\n"
            + "\n".join(
                f"  - Ch.{c['order']}: {c['title']} | orig={c['orig_chars']:,} chars | 30%_floor={c['min_30pct_chars']:,} chars | file=`{SOURCES_DIR / bid / c['orig_file']}`"
                for c in src_manifest["chapters"]
            )
        )
    else:
        mode_guidance = (
            f"VERIFIED MEMORY-ONLY MODE (`memory_only` · {book['book_class']} · ~{est_orig:,} orig chars -> >= {min_chars:,} prose chars across {target_ch} granular chapters):\n"
            "- BEFORE outlining or attributing specific commentarial positions, run `search_web` queries on the book's exact TOC, chapter/sūtra breakdown, and classical commentator stances (e.g., Vyāsa, Vācaspati Miśra, Bhoja, Śaṅkara, Vijñānabhikṣu, or exact chapter-level scholarly claims) so EVERY structural split and attribution is grounded and verified rather than hallucinated!\n"
            "- Include `verifiedUrls` (array of reliable URLs consulted) and `webVerificationSummary` inside `meta.json`."
        )

    # 1. Meta + Faithful Chapter Outline
    meta_path = bdir / "meta.json"
    if not meta_path.exists():
        phase(f"{bid} · Meta & Faithful {target_ch}-Section Outline ({src_mode})")
        meta_prompt = f"""Generate the Master Textual Summary and faithful {target_ch}-Section Chapter Outline for:
ID: {bid} | Title: {book["title"]} | Author/Translator: {book["author_or_translator"]}
Stream: {book["stream_name"]} | Subtheme: {book["subtheme"]} | Focus: {book["focus_for_lay_liberation"]}
Book Class: {book["book_class"]} (~{est_orig:,} orig chars; minimum 30% pure prose = {min_chars:,} chars across {target_ch} sections)

{mode_guidance}

STRICT FIDELITY, READABILITY & ANTI-FLUFF RULES:
1. Write directly to `{meta_path}` using `write_file` (`Overwrite=true`).
2. Ground EVERY claim in the actual structure, doctrines, arguments, terminology, and classical commentators of `{book["title"]}`. Do NOT fabricate stories, fake quotes, or modern workplace metaphors.
3. PLAIN, FLUENT LANGUAGE (FIRST-READ CLARITY): Use simple everyday words and short, clear sentences (aim for 10-18 words per sentence). Avoid heavy academic/PhD jargon (`epistemic`, `soteriological`, `ontological`, `hermeneutic`, `exegesis`, etc.)—say what the text means in clear, direct English. Whenever you use an original Sanskrit/Pāli/Greek/Tibetan term, explain it immediately in plain words.
4. DO NOT include personal schedule advice or lifestyle prescriptions ("2h weekday / 6h weekend", "do this before checking Slack", etc.)—focus purely on regenerating the real substance of the original book!
5. When describing meditative or experiential states, use neutral first-person awareness phrasing (`open first-person awareness`, `the knowing space in which phenomena appear`, `quietly noticing without clinging`).
6. Include `crossStreamSynthesis` mapping how this work's core concepts relate to and diverge from Yoga, Tantra, Kashmir Shaivism, Buddhism, and Stoicism.

Exact JSON schema inside `{meta_path}`:
{{
  "verifiedUrls": ["https://... verified reference URLs checked via search_web or open catalog"],
  "webVerificationSummary": "Brief, plain-language note documenting which TOC / chapter boundaries / commentarial positions were verified via web source or search_web",
  "onePageSummary": {{
    "elevatorPitch": "2 short, clear sentences capturing the book's actual thesis and contribution",
    "executiveSummary": "5-7 clear, well-paced paragraphs (>=2200 chars) in plain everyday English covering historical context, text/commentary structure, main arguments, and core ideas without filler or academic jargon",
    "coreThesis": "1 clear, plain-language paragraph stating the book's main argument and goal",
    "keyPillars": [{{"title": "...", "description": "4-6 short, clear sentences citing exact book concepts, sections, and commentators in simple words"}}],
    "frameworkName": "Name of the text's authentic internal system (e.g. 'Ashtanga & Kriya Architecture')",
    "frameworkSummary": "1 clear paragraph in simple English",
    "frameworkSteps": [{{"step": 1, "name": "...", "summary": "Plain-language summary of the text's own sequential stage"}}],
    "readingRoadmap": [{{"goalOrAudience": "...", "recommendedChapters": "...", "rationale": "Clear rationale grounded in text sections"}}],
    "strengths": ["4-6 genuine strengths of this book & commentary, stated simply (plain strings, NOT objects)"],
    "internalTensionsAndDebates": ["4-6 genuine debates, commentator disagreements, or open tensions within/around the text, explained in plain language (plain strings, NOT objects)"]
  }},
  "neutralAwarenessFraming": "Clear paragraph translating the book's experiential claims into neutral first-person awareness terms without distorting its meaning",
  "crossStreamSynthesis": {{
    "yoga": "How this book agrees with or differs from Pātañjala/Vedāntic/Haṭha Yoga (in plain English)",
    "tantra": "Parallels/contrasts with Śākta/Kaula/Vajrayāna Tantra (in plain English)",
    "kashmirShaivism": "Parallels/contrasts with Trika/Spanda/Pratyabhijñā (in plain English)",
    "buddhism": "Parallels/contrasts with Pāli Suttas, Madhyamaka, Yogācāra, or Zen (in plain English)",
    "stoicism": "Parallels/contrasts with Epictetus, Marcus Aurelius, Seneca, or Stoic psychology (in plain English)"
  }},
  "chapterOutline": [{{"order": 1, "headline": "...", "sectionScope": "Exact chapter/book/pāda/sūtra/verse range"}}]
}}
Ensure `chapterOutline` has EXACTLY {target_ch} numbered sections spanning the ENTIRE book faithfully from start to finish (for sutra/verse works like Yoga Sūtras, subdivide padas into consecutive granular sutra-by-sutra clusters across all {target_ch} sections so NO verses/sutras are skipped!).
Then call `finish` with `{{"status": "ok", "chapters": {target_ch}}}`."""
        res = await agent(
            prompt=meta_prompt,
            schema={
                "type": "object",
                "properties": {
                    "status": {"type": "string"},
                    "chapters": {"type": "integer"},
                },
                "required": ["status"],
            },
            role=f"Meta Outliner {bid}",
        )
        log(f"{bid} meta: {res}")

    meta_obj = json.loads(meta_path.read_text(encoding="utf-8"))
    outline = meta_obj.get("chapterOutline", [])[:target_ch]
    if len(outline) < target_ch:
        for k in range(len(outline) + 1, target_ch + 1):
            outline.append(
                {
                    "order": k,
                    "headline": f"Section {k}",
                    "scope": "Core section",
                    "sectionScope": "Core section",
                }
            )

    # 2. Missing Chapter Chunks in Parallel
    missing_chs = [
        item
        for item in outline
        if not (bdir / f"ch-{int(item['order']):02d}.json").exists()
    ]
    default_ch_orig = round(est_orig / max(target_ch, 1))
    default_ch_min = math.ceil(default_ch_orig * 0.30)
    eff_chunk_sz = 2 if default_ch_min >= 7000 else chapters_per_chunk
    chunks = [
        missing_chs[i : i + eff_chunk_sz]
        for i in range(0, len(missing_chs), eff_chunk_sz)
    ]

    if chunks:
        phase(
            f"{bid} · Faithful >=30% Prose Regeneration ({len(missing_chs)} Ch in {len(chunks)} Chunks)"
        )

        async def run_chunk(chunk_items: list[dict]) -> str:
            nums = [int(c["order"]) for c in chunk_items]
            desc_lines = []
            max_floor = default_ch_min
            for c in chunk_items:
                o = int(c["order"])
                sc = src_chapters.get(o)
                ch_floor = int(sc["min_30pct_chars"]) if sc else default_ch_min
                max_floor = max(max_floor, ch_floor)
                rec_target = ch_floor + 600
                extra_read = (
                    f" | FIRST `read_file` `{SOURCES_DIR / bid / sc['orig_file']}` (orig={sc['orig_chars']:,} chars)"
                    if sc
                    else " | Verify any specific sutra/verse numbers & commentator disagreements via `search_web` before writing"
                )
                desc_lines.append(
                    f"- Write Ch.{o} ('{c['headline']}', scope: {c.get('sectionScope', c.get('scope', ''))}) -> `{bdir}/ch-{o:02d}.json` | REQUIRED `len(content) >= {ch_floor:,}` chars (aim ~{rec_target:,} pure prose chars){extra_read}"
                )
            files_desc = "\n".join(desc_lines)
            ch_prompt = f"""Regenerate faithful, easy-to-read chapter content (>=30% PURE `content` PROSE depth per chapter) for `{bid}: {book["title"]}` ({book["author_or_translator"]}).
Source Mode: `{src_mode}` | Book thesis: {meta_obj["onePageSummary"]["coreThesis"]}

Write EACH chapter below as its own standalone JSON file using `write_file` (`Overwrite=true`):
{files_desc}

STRICT FIDELITY, PLAIN-ENGLISH READABILITY & LENGTH RULES FOR EVERY CHAPTER:
1. SIMPLE, FLUENT ENGLISH FOR FIRST-READ UNDERSTANDING:
   - Write in clear, everyday words and **short sentences (10-18 words on average)**. Break long or nested clauses into crisp, separate sentences.
   - Do NOT write like a PhD thesis! Avoid heavy academic words (`epistemic`, `soteriological`, `ontological`, `hermeneutic`, `phenomenological`, `juxtaposition`, `exegesis`, etc.). Use plain, direct language instead.
   - Keep the book's real Sanskrit/Pāli/Greek/Tibetan terms where needed, and **define each term in simple words right next to it** when it first appears.
   - Depth must come from covering *every* sūtra/verse, example, step, and commentator disagreement in `sectionScope` thoroughly—never from difficult vocabulary or filler padding.
   - COMPLETE PRACTICE DETAILS (CRITICAL): Whenever `sectionScope` describes a meditation, contemplative, yogic, or tantric practice (e.g., breath awareness, body scan, jhāna/samādhi factors, visualization, mantra, mudrā, subtle-body/kuṇḍalinī, prāṇāyāma, dhāraṇā, contemplation of impermanence/non-self, etc.), give the **complete, concrete step-by-step instructions** from the text (posture, anchor/object, exact mental/physical sequence, signs of progress, and obstacles with remedies)—NEVER reduce a practice to a vague 1-sentence summary.
2. ZERO hallucinated stories, ZERO modern workplace/tech analogies ("Slack", "smartphones", "spreadsheets"), ZERO witty banter, ZERO filler padding, and ZERO unsolicited practice schedules/recommendations ("do X for 10 mins").
3. PER-CHAPTER `content` LENGTH REQUIREMENT: Check the REQUIRED `len(content)` character floor above for EACH file (e.g., >= {max_floor:,} pure characters of `content` prose—NOT counting `keyTerms`/`crossStreamParallels`/`diagram`!). Spread this cleanly across 8-12 short, readable paragraphs (3-5 short sentences per paragraph) unpacking EVERY verse/sūtra, classical analogy, and commentator view (`Vyāsa`, `Vācaspati Miśra`, `Bhoja`, `Śaṅkara`, `Vijñānabhikṣu`, etc. as applicable) inside that `sectionScope`.
4. `memory_only` CLAIM VERIFICATION: Whenever citing specific sūtra numbers, original-language definitions, or contrasting specific classical commentators in this range, use `search_web` if needed to confirm accuracy rather than guessing!
5. Neutral first-person awareness phrasing when explaining inner experience (`open first-person awareness`, `noticing thoughts come and go without identifying with them`).
6. `keyTerms`: array of 4-6 exact technical terms from this chapter (`{{"term": "...", "meaning": "Clear, 1-2 short-sentence explanation in plain English"}}`).
7. `crossStreamParallels`: array of 3-5 clear comparisons relating ideas in this chapter to specific concepts in the other streams (`{{"stream": "Buddhism|Stoicism|Kashmir Shaivism|Tantra|Yoga", "concept": "...", "relation": "Clear, simple-English comparison explaining how the two ideas agree or differ"}}`).
8. RICH-TEXT FORMATTING RULES FOR `content` (CRITICAL FOR READABILITY):
   - Use **==double equals==** (`==...==`) to highlight the most important definitions, core insights, and key warnings (roughly 6-12 concise highlights per chapter — never whole paragraphs).
   - Use **bullet lists (`- `) and nested indented sub-bullets (`  - `)** or numbered steps (`1. `) whenever listing **more than 2 items** (e.g., `body (kāya)`, `feelings (vedanā)`, `mind (citta)`, and `mental patterns (dhammas)`), factors, stages, signs, obstacles, arguments, or distinctions — NEVER write 3+ items inline in a single sentence!
   - Use `### Heading` for clear section breaks inside long chapters, `> ` blockquotes for exact key verses/sūtras or aphorisms, and inline Markdown tables (`| Col A | Col B |`) whenever comparing terms or views mid-chapter.
9. `exercises`: whenever the chapter contains a meditation, contemplative, yogic, tantric, or reflective practice/exercise, include its **complete, unabridged step-by-step instructions** as an array of `{{"title": "...", "fullText": "..."}}` (formatted with numbered steps, bullets, and `==highlights==` for cues, posture, object of focus, signs of progress, and obstacles/remedies). Omit or use `[]` only if the chapter contains zero exercises.
10. `tables`: include **1 non-redundant structured table** summarizing the chapter's stages, commentator positions, or comparisons (`{{"title": "...", "caption": "...", "headers": ["...", "..."], "rows": [["...", "..."]]}}`). Do NOT duplicate `keyTerms`, `crossStreamParallels`, and `keyTakeaway` into a generic "Summary Reference" table.
11. `charts`: optional array of visual charts when the chapter has genuine numeric/proportional structure (`{{"type": "bar|horizontal_bar|stacked_bar|line|donut", "title": "...", "caption": "...", "unit": "...", "data": [{{"label": "...", "value": 1, "note": "..."}}]}}`).
12. `diagram`: one valid visual object (`type` in `["cycle", "flow", "matrix", "comparison", "timeline"]`) mapping the chapter's actual steps or logic in short, plain labels, strictly matching one of these exact key shapes:
   - For `"flow"`, `"cycle"`, or `"timeline"`: `{{"type": "flow", "title": "...", "nodes": [{{"label": "...", "sublabel": "..."}}]}}` (>= 3 items in `nodes`)
   - For `"matrix"`: `{{"type": "matrix", "title": "...", "quadrants": [{{"title": "...", "description": "..."}}]}}` (exactly 4 items in `quadrants`)
   - For `"comparison"`: `{{"type": "comparison", "title": "...", "comparison": {{"sideA": {{"title": "...", "items": ["..."]}}, "sideB": {{"title": "...", "items": ["..."]}}}}}}`

Exact schema per `ch-XX.json`:
{{
  "id": "ch-XX",
  "order": 1,
  "headline": "...",
  "sectionScope": "...",
  "content": "...",
  "keyTerms": [{{"term": "...", "meaning": "..."}}],
  "crossStreamParallels": [{{"stream": "...", "concept": "...", "relation": "..."}}],
  "keyTakeaway": "1 sharp sentence faithful to the text",
  "exercises": [{{"title": "...", "fullText": "..."}}],
  "diagram": {{ ... }},
  "charts": [],
  "tables": [{{"title": "...", "caption": "...", "headers": ["...", "..."], "rows": [["...", "..."]]}}]
}}
After writing all files in this chunk, call `finish` with "done"."""
            return await agent(
                prompt=ch_prompt, schema={"type": "string"}, role=f"{bid} Ch {nums}"
            )

        for wave_idx in range(0, len(chunks), 8):
            wave = chunks[wave_idx : wave_idx + 8]
            log(
                f"{bid} · Wave {wave_idx // 8 + 1}/{(len(chunks) + 7) // 8} ({len(wave)} chunks)"
            )
            await parallel(wave, run_chunk)

    # 3. Extras (Faithful Mind Map + 18-22 Idea Cards + Original Text Analogies)
    extras_path = bdir / "extras.json"
    if not extras_path.exists():
        phase(f"{bid} · Faithful Mind Map & Idea Cards")
        titles_list = "; ".join(
            f"{c['order']}. {c['headline']} ({c.get('sectionScope', '')})"
            for c in outline
        )
        ext_prompt = f"""Generate the Conceptual Mind Map and Atomic Idea Cards faithfully extracted from `{bid}: {book["title"]}` ({book["author_or_translator"]}).
Chapters covered: {titles_list}

Write JSON directly to `{extras_path}` using `write_file` (`Overwrite=true`):
{{
  "mindMap": {{
    "label": "{book["title"]}",
    "description": "2-3 sentence faithful thesis in neutral first-person awareness phrasing",
    "children": [
      {{
        "label": "Major Structural Pillar 1..5 (5 primary branches matching the book's architecture)",
        "description": "2-3 sentences faithfully explaining this pillar",
        "children": [
          {{"label": "Core Sub-Concept (5 per pillar -> 30+ total nodes)", "description": "2-3 exact sentences citing specific book doctrines/commentaries and cross-stream parallels"}}
        ]
      }}
    ]
  }},
  "ideaCards": [
    {{"id": "ic-01", "type": "mental-model|concept|commentary-debate|cross-stream", "title": "...", "content": "4-6 short, clear sentences in simple English faithfully unpacking an exact concept, classical metaphor, or cross-stream link from the book (no PhD jargon, no fluff, no lifestyle advice)"}}
  ],
  "textualAnalogies": [
    {{"title": "Authentic Analogy from Text", "explanation": "Exact explanation of a real metaphor used in the book/commentary (never invent modern metaphors)"}}
  ]
}}
REQUIREMENTS:
- 18 to 22 `ideaCards` balanced across `mental-model`, `concept`, `commentary-debate`, and `cross-stream`.
- At least 28 total nodes in `mindMap`, every node having a multi-sentence `description` rooted in the actual text.
- 4 to 6 authentic `textualAnalogies` actually present in the book or its classical commentaries.
Call `finish` with "done" after writing `{extras_path}`."""
        await agent(
            prompt=ext_prompt, schema={"type": "string"}, role=f"{bid} Cards & Map"
        )

    # 4. Validate >=30% Per-Chapter Prose Threshold & Assemble; expand exact short chapters if under floor
    phase(f"{bid} · Validate Per-Chapter >=30% & Assemble")
    proc = subprocess.run(
        ["python3", str(ROOT / "pipeline" / "validate_book.py"), bid],
        capture_output=True,
        text=True,
    )
    log(proc.stdout.strip())
    if proc.returncode != 0:
        state_now = json.loads(STATE_PATH.read_text(encoding="utf-8"))["books"][bid]
        err_notes = state_now.get("notes", "")
        if (
            state_now.get("meta_done")
            and state_now.get("extras_done")
            and "30% floor" in err_notes
        ):
            # Find all chapters under their exact 30% floor
            short_list = []
            for item in outline:
                o = int(item["order"])
                cf = bdir / f"ch-{o:02d}.json"
                if not cf.exists():
                    continue
                ch_obj = json.loads(cf.read_text(encoding="utf-8"))
                cur_len = len(ch_obj.get("content", "").strip())
                sc = src_chapters.get(o)
                ch_floor = int(sc["min_30pct_chars"]) if sc else default_ch_min
                if cur_len < ch_floor:
                    short_list.append((o, cf, cur_len, ch_floor))
            if short_list:
                log(
                    f"{bid} has {len(short_list)} chapter(s) below per-chapter 30% floor; deepening exact chapters..."
                )
                exp_batches = [
                    short_list[i : i + 3] for i in range(0, len(short_list), 3)
                ]

                async def expand_batch(batch_tuples: list[tuple]) -> str:
                    items_txt = "\n".join(
                        f"- `{cf}`: current prose={cl:,} chars, REQUIRED `len(content) >= {fl:,}` chars (expand cleanly with +{fl - cl + 600:,} chars of authentic sutra/verse & commentarial depth)"
                        for o, cf, cl, fl in batch_tuples
                    )
                    expand_prompt = f"""Deepen these specific chapters of `{bid}: {book["title"]}` to meet their exact per-chapter >=30% pure prose floor:
{items_txt}

Read each listed JSON file with `read_file`, expand its `"content"` field strictly with authentic sūtra-by-sūtra / verse-by-verse details, classical commentator views, plain-English explanations of technical terms, and cross-stream comparisons. Write in **simple everyday words and short, fluent sentences (10-18 words)**—never PhD jargon, ZERO fluff, ZERO modern analogies, ZERO lifestyle advice. Use `search_web` if needed to verify exact textual points, and rewrite via `write_file` (`Overwrite=true`). Call `finish` with "expanded"."""
                    return await agent(
                        prompt=expand_prompt,
                        schema={"type": "string"},
                        role=f"{bid} Expand {[x[0] for x in batch_tuples]}",
                    )

                await parallel(exp_batches, expand_batch)
                proc2 = subprocess.run(
                    ["python3", str(ROOT / "pipeline" / "validate_book.py"), bid],
                    capture_output=True,
                    text=True,
                )
                log(proc2.stdout.strip())

    return {"id": bid}


await pipeline(targets, process_book)

phase("Rebuild Static HTML Site")
html_proc = subprocess.run(
    ["python3", str(ROOT / "pipeline" / "build_html.py")],
    capture_output=True,
    text=True,
)
if html_proc.returncode != 0:
    raise RuntimeError(
        f"build_html.py failed ({html_proc.returncode}): {html_proc.stderr}"
    )
log(html_proc.stdout.strip())
stat_proc = subprocess.run(
    ["python3", str(ROOT / "pipeline" / "status.py")], capture_output=True, text=True
)
print(stat_proc.stdout)
