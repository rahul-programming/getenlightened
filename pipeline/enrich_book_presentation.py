#!/usr/bin/env python3
"""Enrich existing getenlightened chapters to match BookAtlas visual presentation:
- Add crisp `###` section headings derived from each chapter's own real structure (2-5 per chapter).
- Promote authentic quoted teachings / key core statements into `> ` callout blockquotes (1-2 per chapter).
- Convert sequential ordinal bullets (`- **First:**`, `- **Second:**`, ...) into clean `1. ` numbered lists.
- Add a clean `---` divider before the closing synthesis paragraph in longer chapters.
- Extract genuine step-by-step practice/meditation sections into `exercises` cards (no fabrication).
Idempotent: safe to re-run without duplicating headings, quotes, or dividers.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BOOKS_DATA = ROOT / "content" / "books-data"

ORDINAL_BULLET_RE = re.compile(
    r"^- \*\*(First(?:ly)?|Second(?:ly)?|Third(?:ly)?|Fourth(?:ly)?|Fifth(?:ly)?|Sixth(?:ly)?|Finally|Step\s+\d+):?\*\*\s+",
    re.I,
)

SECTION_MATCH_RE = re.compile(
    r"^(?:In\s+)?((?:Chapter|Section|Part|Verse|S[uū]tra|Hymn|Book|Discourse|Letter|Sermon|Lesson|Stage|Step|Pillar|Phase|Path|Factor|Limb|Division|Group)\s+[IVXLCDM\d.]+(?:\s*,\s*Section\s+[IVXLCDM\d.]+)?)\b",
    re.I,
)

TRANSITION_TOPIC_RE = re.compile(
    r"^(?:To\s+(?:ground|give|clarify|help|explain|show|illustrate|understand)|"
    r"Moving\s+(?:to|from|beyond|into|on)|"
    r"Turning\s+(?:to|now\s+to|back\s+to)|"
    r"Next\s+(?:comes?|he|she|the|we|it)|"
    r"Across\s+(?:these|this|the|all)|"
    r"Finally,\s+|"
    r"In\s+contrast,\s+|"
    r"By\s+contrast,\s+|"
    r"Approached\s+in\s+the\s+right\s+spirit|"
    r"Taken\s+together|"
    r"Read\s+together|"
    r"In\s+practice|"
    r"Practically,\s+|"
    r"Immediately\s+following|"
    r"Beyond\s+the\s+)",
    re.I,
)

QUOTE_LINE_RE = re.compile(r'(["“][^"”]{28,220}["”]|[\'‘][^\'’]{28,200}[\'’])')

PRACTICE_CUE_RE = re.compile(
    r"\b(posture|cross-legged|sit upright|back straight|spine|inhalation|exhalation|"
    r"in-breath|out-breath|breath awareness|body scan|observe the breath|watch the breath|"
    r"four postures|walking|standing|sitting|lying down|cemetery|anatomical parts|"
    r"visualize|mantra|mudr[aā]|pr[aā][nṇ][aā]y[aā]ma|dh[aā]ra[nṇ][aā]|sam[aā]dhi|jh[aā]na|"
    r"vipassan[aā]|meditator|practitioner|step-by-step|hindrance|remedy|anchor|nimitta|"
    r"loving-kindness|equanimity|contemplate|focus|attention)\b",
    re.I,
)


DANGLING_TAIL = {
    "of", "the", "a", "an", "to", "in", "on", "for", "with", "and", "or",
    "as", "by", "from", "at", "into", "through", "between", "among", "about",
    "that", "which", "who", "how", "why", "when", "where", "its", "his", "her",
    "their", "our", "is", "are", "was", "were", "be", "also", "very", "more",
    "than", "different", "complete", "overall", "basic", "new", "main",
}


def clean_title_words(text: str, max_words: int = 8) -> str:
    """Turn a short phrase into a clean, non-truncated heading fragment."""
    t = re.sub(r"[=*_`]", "", text).strip()
    t = re.sub(r"\s+", " ", t)
    t = t.rstrip(".,;:—–-")
    words = t.split()
    if len(words) > max_words:
        words = words[:max_words]
    while len(words) > 2 and words[-1].lower().strip(".,;:—–-()") in DANGLING_TAIL:
        words.pop()
    res = " ".join(words).rstrip(".,;:—–-()")
    if res and res[0].islower():
        res = res[0].upper() + res[1:]
    return res


def derive_heading_for_block(block: str, idx: int, total: int, ch: dict) -> str | None:
    """Derive a natural, faithful `###` heading from the paragraph itself."""
    first_line = block.splitlines()[0].strip()
    if first_line.startswith(("#", ">", "-", "*", "|", "```")) or re.match(r"^\d+[.)]\s", first_line):
        return None
    plain = re.sub(r"==([^=]+)==", r"\1", first_line).strip()
    if len(plain) < 55:
        return None

    # 1. Explicit structural reference (Chapter X, Section I.2, Part One, Sūtra 3, etc.)
    m_sec = SECTION_MATCH_RE.match(plain)
    if m_sec:
        label = m_sec.group(1).strip()
        rest = plain[m_sec.end() :].lstrip(" ,:—–-")
        # Extract crisp subject words from rest of the first sentence
        sent1 = re.split(r"(?<=[.!?])\s+", rest)[0]
        # Strip leading verb like "surveys", "examines", "explores", "presents", "opens", "turns to"
        subj = re.sub(
            r"^(?:the\s+\w+\s+|\w+\s+)?(?:surveys?|examines?|explores?|presents?|opens?|turns?\s+to|looks?\s+at|"
            r"introduces?|explains?|traces?|describes?|discusses?|analyzes?|covers?|reviews?|maps?|lays?\s+out|"
            r"shows?|unpacks?|contrasts?|compares?|asks?|begins?|focuses?\s+on|addresses?)\s+",
            "",
            sent1,
            flags=re.I,
        ).strip()
        sub_label = clean_title_words(subj, 8)
        if sub_label and len(sub_label) >= 6:
            return f"{label}: {sub_label}"
        return label

    # 2. Named key term defined in the first sentence
    for kt in ch.get("keyTerms", []) or []:
        term = str(kt.get("term", "")).split("(")[0].strip()
        if len(term) >= 5 and re.search(rf"\b{re.escape(term)}\b", plain[:140], re.I):
            if idx == 0:
                continue
            return f"Understanding {term}"

    # 3. Closing synthesis / takeaway transition
    if idx >= total - 2 and re.match(r"^(?:Across|Taken together|Read together|Approached in|In sum|Ultimately|Overall)\b", plain, re.I):
        return "Synthesis & Key Perspective"

    # 4. Clear topical transition
    m_tr = TRANSITION_TOPIC_RE.match(plain)
    if m_tr:
        sent1 = re.split(r"(?<=[.!?])\s+", plain)[0]
        after_comma = sent1.split(",", 1)[1].strip() if "," in sent1[:55] else sent1
        after_clean = re.sub(
            r"^(?:the\s+author|he|she|they|this\s+section|this\s+chapter|the\s+text|the\s+book|"
            r"the\s+discourse|the\s+sutta|the\s+commentary)\s+"
            r"(?:explains?|notes?|shows?|argues?|describes?|highlights?|adds?|stresses?|points?\s+out|"
            r"examines?|offers?|gives?|provides?|lists?|presents?|turns?\s+to|concludes?)\s+",
            "",
            after_comma,
            flags=re.I,
        ).strip()
        title = clean_title_words(after_clean, 6)
        if title and 8 <= len(title) <= 58:
            return title

    return None


def convert_ordinal_bullets_to_ol(blocks: list[str]) -> tuple[list[str], int]:
    """Convert sequential `- **First:** ... - **Second:** ...` blocks into `1. ` numbered lists."""
    converted = 0
    out: list[str] = []
    for b in blocks:
        lines = b.splitlines()
        if len(lines) >= 2 and all(ORDINAL_BULLET_RE.match(l.strip()) for l in lines if l.strip()):
            numbered = []
            n = 1
            for l in lines:
                s = l.strip()
                if not s:
                    continue
                numbered.append(f"{n}. " + s[2:])
                n += 1
            out.append("\n".join(numbered))
            converted += 1
        else:
            out.append(b)
    return out, converted


def promote_key_quote(blocks: list[str]) -> tuple[list[str], int]:
    """Promote 1 clean memorable quoted/aphoristic sentence into a `> ` blockquote callout."""
    if any(b.lstrip().startswith("> ") for b in blocks):
        return blocks, 0

    best_idx = -1
    best_quote = ""
    for idx, b in enumerate(blocks):
        if idx == 0 or "\n" in b or b.lstrip().startswith(("#", ">", "-", "*", "|")):
            continue
        if len(b) > 420 or len(b) < 60:
            continue
        m = QUOTE_LINE_RE.search(b)
        if m:
            q = m.group(1).strip().strip('"\'“”‘’').strip()
            if 35 <= len(q) <= 190 and q.count(" ") >= 5:
                best_idx = idx
                best_quote = q
                break

    if best_idx == -1:
        return blocks, 0

    # Insert as a crisp callout blockquote directly after the paragraph containing it
    # (preserves original paragraph word-for-word so char depth never drops!)
    quote_block = f"> “{best_quote}”"
    new_blocks = blocks[: best_idx + 1] + [quote_block] + blocks[best_idx + 1 :]
    return new_blocks, 1


def extract_rich_exercises(ch: dict) -> list[dict]:
    """Extract genuine practice/meditation passages into a full-text exercise card if missing."""
    if ch.get("exercises"):
        return []
    content = ch.get("content", "")
    blocks = [b for b in content.split("\n\n") if b.strip()]
    practice_blocks: list[str] = []
    for b in blocks:
        if b.lstrip().startswith(("#", ">")):
            continue
        cues = len(PRACTICE_CUE_RE.findall(b))
        if cues >= 4 and len(b) >= 160:
            practice_blocks.append(b)
    if not practice_blocks:
        return []

    formatted: list[str] = []
    for pb in practice_blocks[:3]:
        clean = re.sub(r"==([^=]+)==", r"\1", pb).strip()
        if "\n- " in clean or "\n1. " in clean:
            formatted.append(clean)
        else:
            sents = re.split(r"(?<=[.!?])\s+(?=[A-Z“\"‘'])", clean)
            steps = []
            for s in sents:
                sc = s.strip()
                if len(sc) < 25:
                    continue
                if re.search(r"\b(posture|back straight|cross-legged|in-breath|out-breath|anchor|sign|obstacle|hindrance|remedy|resolve)\b", sc, re.I):
                    steps.append(f"- =={sc}==")
                else:
                    steps.append(f"- {sc}")
            if steps:
                formatted.append("\n".join(steps))
    if not formatted:
        return []

    return [
        {
            "title": f"Step-by-Step Practice: {ch.get('headline', 'Core Exercise')}",
            "fullText": "\n\n".join(formatted),
        }
    ]


def enrich_chapter(ch: dict) -> tuple[bool, dict[str, int]]:
    stats = {"headings": 0, "quotes": 0, "ol": 0, "dividers": 0, "exercises": 0}
    content = ch.get("content", "")
    if not content:
        return False, stats

    blocks = [b for b in content.split("\n\n") if b.strip()]
    has_headings = any(b.lstrip().startswith("### ") for b in blocks)
    changed = False

    # 1. Convert sequential ordinal bullets -> numbered lists
    blocks, ol_cnt = convert_ordinal_bullets_to_ol(blocks)
    if ol_cnt:
        stats["ol"] += ol_cnt
        changed = True

    # 2. Add `###` section headings (skip if chapter already has headings)
    if not has_headings and len(blocks) >= 5:
        out_blocks: list[str] = []
        since_heading = 99
        used_titles: set[str] = set()
        for idx, b in enumerate(blocks):
            is_last = idx == len(blocks) - 1
            # Never put a heading before the very first intro paragraph
            if idx >= 1 and since_heading >= 3 and stats["headings"] < 5:
                title = derive_heading_for_block(b, idx, len(blocks), ch)
                if title and title.lower() not in used_titles:
                    used_titles.add(title.lower())
                    if is_last and len(blocks) >= 8 and not out_blocks[-1].strip() == "---":
                        out_blocks.append("---")
                        stats["dividers"] += 1
                    out_blocks.append(f"### {title}")
                    stats["headings"] += 1
                    since_heading = 0
                    changed = True
            elif is_last and len(blocks) >= 8 and not any(x.strip() == "---" for x in out_blocks):
                out_blocks.append("---")
                stats["dividers"] += 1
                changed = True
            out_blocks.append(b)
            if not b.lstrip().startswith(("#", ">", "---")):
                since_heading += 1
        blocks = out_blocks

    # 3. Promote 1 authentic quoted line into a `> ` callout blockquote
    blocks, q_cnt = promote_key_quote(blocks)
    if q_cnt:
        stats["quotes"] += q_cnt
        changed = True

    if changed:
        ch["content"] = "\n\n".join(blocks)

    # 4. Extract genuine practice/meditation instructions if missing
    if not ch.get("exercises"):
        exs = extract_rich_exercises(ch)
        if exs:
            ch["exercises"] = exs
            stats["exercises"] += len(exs)
            changed = True

    return changed, stats


def main() -> None:
    files = sorted(BOOKS_DATA.glob("*/ch-*.json"))
    totals = {"headings": 0, "quotes": 0, "ol": 0, "dividers": 0, "exercises": 0}
    updated = 0
    for fp in files:
        data = json.loads(fp.read_text(encoding="utf-8"))
        changed, st = enrich_chapter(data)
        if changed:
            fp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            updated += 1
            for k in totals:
                totals[k] += st[k]

    print(
        f"Enriched {updated}/{len(files)} chapters:\n"
        f"  - ### section headings added:        {totals['headings']}\n"
        f"  - > callout blockquotes added:       {totals['quotes']}\n"
        f"  - Sequential lists -> numbered <ol>: {totals['ol']}\n"
        f"  - Closing --- dividers added:        {totals['dividers']}\n"
        f"  - Practice exercise cards extracted: {totals['exercises']}"
    )


if __name__ == "__main__":
    main()
