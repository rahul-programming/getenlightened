#!/usr/bin/env python3
"""Idempotently retrofit existing getenlightened chapters with BookAtlas rich-text features:
1. ==highlight== emphasis for key definitional/insight sentences (never altering meaning).
2. Convert dense inline colon/enumeration/comma lists (>2 items) into clean Markdown bullets.
3. Keep structured diagram framework/comparison `tables` (removing redundant Summary Reference tables).
4. Surface genuine step-by-step practice/meditation passages as `exercises` cards
   while preserving full `content` so every chapter stays >=30% original depth.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BOOKS_DATA = ROOT / "content" / "books-data"

# Signal patterns for highlighting important standalone sentences (no fluff)
HIGHLIGHT_PATTERNS = [
    re.compile(r"\b(literally means|means ['‘\"][^'’\"]+['’\"]|refers to|is defined as)\b", re.I),
    re.compile(r"\b(the root of|the core of|the heart of|the central point|the key point|the crucial|the essential)\b", re.I),
    re.compile(r"\b(not\b.{4,45}\bbut\b|rather than|does not mean|is not a\b.{3,35}\bbut\b)", re.I),
    re.compile(r"\b(open first-person awareness|without identifying|letting go|direct seeing|freedom from suffering)\b", re.I),
    re.compile(r"\b(must never|never confuse|the danger is|the main trap|the common error|warning)\b", re.I),
]

PRACTICE_CUE_RE = re.compile(
    r"\b(posture|cross-legged|sit upright|spine|inhalation|exhalation|in-breath|out-breath|"
    r"breath awareness|body scan|observe the breath|watch the breath|anchor of attention|"
    r"visualize|mantra|mudr[aā]|pr[aā][nṇ][aā]y[aā]ma|dh[aā]ra[nṇ][aā]|sam[aā]dhi|jh[aā]na|"
    r"vipassan[aā]|step by step|mental sequence|sign of progress|nimitta|hindrance|"
    r"remedy|contemplate|meditate|focus attention|place attention|rest awareness)\b",
    re.I,
)

INSTRUCTION_VERB_RE = re.compile(
    r"\b(sit|place|focus|observe|notice|watch|breathe|inhale|exhale|hold|release|"
    r"return|bring|keep|repeat|chant|visualize|contemplate|let go|relax|remain|scan|feel)\b",
    re.I,
)


def split_sentences(text: str) -> list[str]:
    """Split a paragraph into clean sentences without breaking abbreviations or ==highlight== wrappers."""
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z“\"‘'(=])|(?<=[.!?]==)\s+(?=[A-Z“\"‘'(=])", text.strip())
    return [p.strip() for p in parts if p.strip()]


def score_highlight_sentence(sent: str, key_terms: list[str], takeaway_words: set[str]) -> float:
    # Skip sentences that are too short or way too long, or already formatted
    if len(sent) < 42 or len(sent) > 210:
        return 0.0
    if "==" in sent or sent.startswith(("#", "-", "*", ">", "|")) or re.match(r"^\d+[.)]\s", sent):
        return 0.0
    score = 0.0
    for pat in HIGHLIGHT_PATTERNS:
        if pat.search(sent):
            score += 2.0
    low = sent.lower()
    for term in key_terms:
        t = term.split("(")[0].strip().lower()
        if len(t) >= 4 and t in low:
            score += 0.6
    if takeaway_words:
        words = set(re.findall(r"[a-z]{4,}", low))
        overlap = len(words & takeaway_words)
        if overlap >= 3:
            score += 1.5 + overlap * 0.15
    return score


LIST_INTRO_RE = re.compile(
    r"^(?P<head>.{10,220}?\b(?:"
    r"such as|including|includes|include|namely|for example|for instance|"
    r"consists? of|consisting of|comprises?|divided into|grouped into|"
    r"covers?|examines?|traces?|describes?|lists?|names?|identifies?|"
    r"observes?|notices?|notes?|cultivates?|arouses?|develops?|practices?|"
    r"dwells?|abides?|stays?|remains?|becoming|being|"
    r"between|among|across|into|through|like|called|labeled|marked|defined as|"
    r"types of|kinds of|forms of|stages of|states of|states like|"
    r"foundations of|factors of|limbs of|steps of|ways of|aspects of|layers of|"
    r"areas of|qualities of|are|were"
    r"))\s+(?P<tail>[^:]+)$",
    re.I,
)

CLAUSE_START_RE = re.compile(
    r"^(?:and |or )?(?:later|then|while|which|who|when|because|where|although|though|"
    r"he|she|they|it|we|you|this|that|these|those|but|yet|so|even|also|still|now|"
    r"before|after|since|until|unless|if|as|how|why|here|there)\b",
    re.I,
)

BAD_INTRO_RE = re.compile(r"\b(?:just as|as soon as|even if|no longer|so that)\b", re.I)

TRAILING_CLAUSE_RE = re.compile(
    r"^(?P<item>.+?)(?:,\s+(?P<trail>(?:putting|setting|letting|leaving|leading|turning|"
    r"making|bringing|giving|taking|showing|helping|creating|building|causing|"
    r"moving|stopping|opening|closing|keeping|holding|seeing|knowing|feeling|"
    r"as they|as it|while|until|before|after|which|who|where|when|so that|in order to)\b.+))$",
    re.I,
)

SUMMARY_REF_TITLE_RE = re.compile(r"^Chapter\s*\d*\s*Summary Reference$", re.I)


def split_top_level_commas(text: str) -> list[str]:
    """Split text by commas outside parentheses/brackets/quotes."""
    parts: list[str] = []
    buf: list[str] = []
    depth = 0
    for ch in text:
        if ch in "([":
            depth += 1
        elif ch in ")]" and depth > 0:
            depth -= 1
        if ch == "," and depth == 0:
            parts.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if buf:
        parts.append("".join(buf).strip())
    return [p for p in parts if p]


def _extract_comma_list_from_sentence(sent: str) -> tuple[str, int]:
    """Convert a sentence containing a genuine >2-item comma list into intro + bullets."""
    # Never split already-formatted block lines
    if "\n" in sent or sent.startswith(("#", ">", "|", "-", "*", "•")):
        return sent, 0

    stripped = sent.strip()
    is_highlighted = stripped.startswith("==") and stripped.endswith("==") and len(stripped) > 4
    if is_highlighted:
        core = stripped[2:-2].strip()
    else:
        # Skip partial inline highlights so we never break ==...== pairs
        if "==" in stripped:
            return sent, 0
        core = stripped

    if core.count(",") < 2:
        return sent, 0

    trailing_punct = ""
    if core.endswith((".", "!", "?")):
        trailing_punct = core[-1]
        core = core[:-1].strip()

    # Prefer splitting at a colon first if present outside parens
    has_colon = False
    head = ""
    tail = ""
    if ":" in core:
        cidx = core.find(":")
        before = core[:cidx]
        if before.count("(") == before.count(")"):
            head = core[: cidx + 1].strip()
            tail = core[cidx + 1 :].strip()
            has_colon = True
    if not tail:
        m = LIST_INTRO_RE.match(core)
        if not m:
            return sent, 0
        head = m.group("head").strip()
        tail = m.group("tail").strip()
        if BAD_INTRO_RE.search(head):
            return sent, 0
        if not head.endswith(":"):
            head = head + ":"
    elif BAD_INTRO_RE.search(head):
        return sent, 0

    # Must have an "and" or "or" before the final item
    if not re.search(r",\s+(?:and|or)\s+", tail, re.I):
        return sent, 0

    raw_items = split_top_level_commas(tail)
    if not (3 <= len(raw_items) <= 12):
        return sent, 0

    # Locate the final list item starting with "and " or "or " (may have a trailing clause after it!)
    and_idx = None
    for idx in range(len(raw_items) - 1, 1, -1):
        if re.match(r"^(?:and|or)\s+", raw_items[idx], re.I):
            and_idx = idx
            break
    if and_idx is None:
        return sent, 0

    trailing_note = ""
    if and_idx < len(raw_items) - 1:
        trailing_note = ", ".join(raw_items[and_idx + 1 :]).strip()
        raw_items = raw_items[: and_idx + 1]

    raw_items[-1] = re.sub(r"^(?:and|or)\s+", "", raw_items[-1], flags=re.I).strip()

    # Check if the final item itself carries a trailing adverbial/participial clause
    tm = TRAILING_CLAUSE_RE.match(raw_items[-1])
    if tm:
        raw_items[-1] = tm.group("item").strip()
        extra_trail = tm.group("trail").strip()
        trailing_note = f"{extra_trail}, {trailing_note}".strip(", ") if trailing_note else extra_trail

    # Also handle "as they arise and pass" without a comma before "as they"
    m_as = re.match(r"^(.{2,60}?)\s+((?:as they|as it|while|until|before|after|when)\s+.+)$", raw_items[-1], re.I)
    if m_as and not tm:
        raw_items[-1] = m_as.group(1).strip()
        extra_trail = m_as.group(2).strip()
        trailing_note = f"{extra_trail}, {trailing_note}".strip(", ") if trailing_note else extra_trail

    if not (3 <= len(raw_items) <= 12):
        return sent, 0

    cleaned_items: list[str] = []
    for idx, it in enumerate(raw_items):
        if not it or len(it) < 3 or len(it) > 120:
            return sent, 0
        if it.count("(") != it.count(")"):
            return sent, 0
        # Reject unbalanced quotes or embedded clause splices like "' or 'this is..."
        if it.count('"') % 2 != 0:
            return sent, 0
        if re.search(r"['’]\s+(?:or|and)\s+['‘]", it, re.I):
            return sent, 0
        if re.search(r"\b(?:is|are|means|was|were)\b", it, re.I) and idx < len(raw_items) - 1:
            return sent, 0
        # Reject clauses masquerading as list items (allow subject pronoun on item 0 after an explicit colon,
        # e.g. "operate on three levels: they twist X, color Y, and harden into Z.")
        if CLAUSE_START_RE.match(it) and not (has_colon and idx == 0):
            return sent, 0
        c = it[0].upper() + it[1:] if it[0].islower() else it
        cleaned_items.append(c)

    head_out = f"=={head}==" if is_highlighted else head
    bullets = "\n".join(f"- {it}" for it in cleaned_items)
    if trailing_note:
        t_clean = trailing_note[0].upper() + trailing_note[1:] if trailing_note[0].islower() else trailing_note
        return f"{head_out}\n{bullets}\n\n{t_clean}{trailing_punct}", 1
    return f"{head_out}\n{bullets}", 1


def convert_inline_lists_in_para(para: str) -> tuple[str, int]:
    """Convert clear inline enumerations and >2-item comma lists into Markdown bullets/steps."""
    trimmed = para.strip()
    # Skip already formatted markdown blocks
    if (
        not trimmed
        or trimmed.startswith(("#", ">", "|", "-", "*", "•"))
        or re.match(r"^\d+[.)]\s", trimmed)
        or "\n" in trimmed
    ):
        return para, 0

    # Pattern A: "Intro text: First, ... Second, ... Third, ..." (or Firstly/Secondly/Thirdly)
    m_seq = re.search(
        r"\b(First(?:ly)?)[,:]\s+(.+?)\s+(Second(?:ly)?)[,:]\s+(.+?)(?:\s+(Third(?:ly)?)[,:]\s+(.+?))?(?:\s+(Fourth(?:ly)?)[,:]\s+(.+?))?(?:\s+(Finally|Fifth(?:ly)?)[,:]\s+(.+))?$",
        trimmed,
    )
    if m_seq and m_seq.group(3):
        prefix = trimmed[: m_seq.start()].strip()
        items = []
        pairs = [
            (m_seq.group(1), m_seq.group(2)),
            (m_seq.group(3), m_seq.group(4)),
            (m_seq.group(5), m_seq.group(6)),
            (m_seq.group(7), m_seq.group(8)),
            (m_seq.group(9), m_seq.group(10)),
        ]
        for label, body in pairs:
            if label and body:
                b = body.strip()
                if b and len(b) >= 18:
                    items.append(f"- **{label}:** {b}")
        if len(items) >= 3:
            if prefix:
                return prefix + "\n\n" + "\n".join(items), 1
            return "\n".join(items), 1

    # Pattern B: "Intro sentence ending with colon: item1; item2; item3."
    if ":" in trimmed and ";" in trimmed:
        colon_idx = trimmed.find(":")
        head = trimmed[: colon_idx + 1].strip()
        tail = trimmed[colon_idx + 1 :].strip()
        if 15 <= len(head) <= 220 and tail.count(";") >= 2:
            raw_parts = [p.strip() for p in tail.split(";") if p.strip()]
            if 3 <= len(raw_parts) <= 10 and all(12 <= len(p) <= 240 for p in raw_parts):
                bullets = []
                for idx, p in enumerate(raw_parts):
                    clean_p = p
                    if idx == len(raw_parts) - 1:
                        clean_p = re.sub(r"^(?:and|or)\s+", "", clean_p, flags=re.I)
                    if clean_p and clean_p[0].islower():
                        clean_p = clean_p[0].upper() + clean_p[1:]
                    bullets.append(f"- {clean_p}")
                return head + "\n\n" + "\n".join(bullets), 1

    # Pattern C: Inline comma-separated lists with >2 items (e.g., "body (kāya), feelings (vedanā), mind (citta), and dhammas.")
    sents = split_sentences(trimmed)
    out_blocks: list[str] = []
    converted = 0
    buf_prose: list[str] = []
    for s in sents:
        res, c = _extract_comma_list_from_sentence(s)
        if c:
            if buf_prose:
                out_blocks.append(" ".join(buf_prose))
                buf_prose = []
            out_blocks.append(res)
            converted += c
        else:
            buf_prose.append(s)
    if buf_prose:
        out_blocks.append(" ".join(buf_prose))
    if converted:
        return "\n\n".join(out_blocks), converted

    return para, 0


def retrofit_content(ch: dict) -> tuple[str, int, int]:
    """Return (updated_content, highlights_added, lists_converted)."""
    content = ch.get("content", "")
    if not content:
        return content, 0, 0

    already_highlighted = "==" in content
    paras = [p for p in content.split("\n\n") if p.strip()]

    # 1. Convert inline lists -> bullets
    lists_converted = 0
    new_paras: list[str] = []
    for p in paras:
        updated_p, conv = convert_inline_lists_in_para(p)
        new_paras.append(updated_p)
        lists_converted += conv

    # 2. Add ==highlight== emphasis to top 2-4 key sentences (only if none exist yet)
    highlights_added = 0
    if not already_highlighted:
        key_terms = [kt.get("term", "") for kt in ch.get("keyTerms", []) if isinstance(kt, dict)]
        takeaway = str(ch.get("keyTakeaway", "")).lower()
        takeaway_words = set(re.findall(r"[a-z]{4,}", takeaway))

        candidates: list[tuple[float, int, int, str]] = []
        para_sents: list[list[str]] = []
        for pi, p in enumerate(new_paras):
            if "\n" in p or p.lstrip().startswith(("#", "-", "*", ">", "|")) or re.match(r"^\d+[.)]\s", p.lstrip()):
                para_sents.append([])
                continue
            sents = split_sentences(p)
            para_sents.append(sents)
            for si, s in enumerate(sents):
                sc = score_highlight_sentence(s, key_terms, takeaway_words)
                if sc >= 2.0:
                    candidates.append((sc, pi, si, s))

        # Pick up to 3-4 best distinct paragraphs (spread evenly across the chapter)
        candidates.sort(key=lambda x: x[0], reverse=True)
        chosen: dict[int, int] = {}
        max_hl = min(4, max(2, len(new_paras) // 3))
        for _sc, pi, si, _s in candidates:
            if pi in chosen:
                continue
            chosen[pi] = si
            if len(chosen) >= max_hl:
                break

        for pi, si in chosen.items():
            sents = para_sents[pi]
            if 0 <= si < len(sents):
                sents[si] = f"=={sents[si]}=="
                new_paras[pi] = " ".join(sents)
                highlights_added += 1

    return "\n\n".join(new_paras), highlights_added, lists_converted


def build_summary_tables(ch: dict) -> list[dict]:
    """Build non-redundant structured table strictly from the chapter's diagram framework."""
    tables: list[dict] = []

    # Table from diagram structure when rich enough (skip redundant Summary Reference table)
    diag = ch.get("diagram") or {}
    if isinstance(diag, dict):
        dtype = diag.get("type")
        dtitle = str(diag.get("title") or "Structured Framework").strip()
        if dtype in ("flow", "cycle", "timeline") and isinstance(diag.get("nodes"), list) and len(diag["nodes"]) >= 3:
            drows = []
            for idx, node in enumerate(diag["nodes"], 1):
                if isinstance(node, dict):
                    lbl = str(node.get("label") or node.get("title") or f"Step {idx}").strip()
                    sub = str(node.get("sublabel") or node.get("detail") or node.get("description") or "").strip()
                    if lbl or sub:
                        drows.append([idx, lbl, sub])
            if len(drows) >= 3:
                tables.append(
                    {
                        "title": dtitle,
                        "caption": f"Tabular view of the chapter's {dtype} structure.",
                        "headers": ["#", "Stage / Node", "Detail"],
                        "rows": drows,
                    }
                )
        elif dtype == "matrix" and isinstance(diag.get("quadrants"), list) and len(diag["quadrants"]) == 4:
            drows = []
            for idx, q in enumerate(diag["quadrants"], 1):
                if isinstance(q, dict):
                    lbl = str(q.get("title") or q.get("label") or f"Quadrant {idx}").strip()
                    desc = str(q.get("description") or q.get("detail") or "").strip()
                    drows.append([idx, lbl, desc])
            if len(drows) == 4:
                tables.append(
                    {
                        "title": dtitle,
                        "caption": "Tabular view of the chapter's four-part matrix.",
                        "headers": ["#", "Quadrant", "Description"],
                        "rows": drows,
                    }
                )
        elif dtype == "comparison" and isinstance(diag.get("comparison"), dict):
            sa = diag["comparison"].get("sideA") or {}
            sb = diag["comparison"].get("sideB") or {}
            ia = sa.get("items") or sa.get("points") or []
            ib = sb.get("items") or sb.get("points") or []
            if ia and ib:
                n = max(len(ia), len(ib))
                drows = [[str(ia[k]) if k < len(ia) else "", str(ib[k]) if k < len(ib) else ""] for k in range(n)]
                tables.append(
                    {
                        "title": dtitle,
                        "caption": "Side-by-side comparison table from this chapter.",
                        "headers": [str(sa.get("title") or "Side A"), str(sb.get("title") or "Side B")],
                        "rows": drows,
                    }
                )

    return tables


def extract_exercises(ch: dict) -> list[dict]:
    """Extract genuine practice/meditation instructions into a structured exercise card (no fabrication)."""
    content = ch.get("content", "")
    if not content:
        return []

    matched_paras: list[str] = []
    for p in content.split("\n\n"):
        clean = p.strip()
        if len(clean) < 120:
            continue
        cues = len(PRACTICE_CUE_RE.findall(clean))
        verbs = len(INSTRUCTION_VERB_RE.findall(clean))
        # Strict threshold so we only surface real practice/technique guidance
        if cues >= 3 and verbs >= 3:
            matched_paras.append(clean)

    if not matched_paras:
        return []

    # Format extracted practice text cleanly as numbered steps / bullets
    steps_out: list[str] = []
    step_num = 1
    for mp in matched_paras[:3]:
        # Keep existing markdown lists intact
        if "\n- " in mp or mp.startswith("- "):
            steps_out.append(mp)
            continue
        for s in split_sentences(mp):
            s_clean = s.replace("==", "").strip()
            if len(s_clean) < 25:
                continue
            if re.search(r"\b(posture|anchor|in-breath|out-breath|sign of progress|remedy|obstacle|hindrance)\b", s_clean, re.I):
                steps_out.append(f"{step_num}. =={s_clean}==")
            else:
                steps_out.append(f"{step_num}. {s_clean}")
            step_num += 1
            if step_num > 12:
                break
        if step_num > 12:
            break

    if len(steps_out) < 3:
        return []

    return [
        {
            "title": f"Practice & Technique Steps: {ch.get('headline', 'Core Exercise')}",
            "fullText": "\n".join(steps_out),
        }
    ]


def main() -> None:
    ch_files = sorted(BOOKS_DATA.glob("*/ch-*.json"))
    books_touched = set()
    total_hl = 0
    total_lists = 0
    total_tables_added = 0
    total_tables_removed = 0
    total_ex_added = 0
    chapters_updated = 0

    for fp in ch_files:
        data = json.loads(fp.read_text(encoding="utf-8"))
        changed = False

        new_content, hl_add, list_add = retrofit_content(data)
        if new_content != data.get("content", ""):
            data["content"] = new_content
            total_hl += hl_add
            total_lists += list_add
            changed = True

        # Remove redundant "Chapter X Summary Reference" tables
        if isinstance(data.get("tables"), list):
            before = len(data["tables"])
            kept = [
                t for t in data["tables"]
                if not SUMMARY_REF_TITLE_RE.match(str((t or {}).get("title", "")).strip())
            ]
            removed = before - len(kept)
            if removed > 0:
                total_tables_removed += removed
                data["tables"] = kept
                changed = True

        if not data.get("tables"):
            tbls = build_summary_tables(data)
            if tbls:
                data["tables"] = tbls
                total_tables_added += len(tbls)
                changed = True

        if not data.get("exercises"):
            exs = extract_exercises(data)
            if exs:
                data["exercises"] = exs
                total_ex_added += len(exs)
                changed = True

        if changed:
            fp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            books_touched.add(fp.parent.name)
            chapters_updated += 1

    print(
        f"Retrofitted {chapters_updated}/{len(ch_files)} chapters across {len(books_touched)} books:\n"
        f"  - Emphasis highlights (==...==) added:     {total_hl}\n"
        f"  - Inline lists converted to bullets:       {total_lists}\n"
        f"  - Redundant Summary Ref tables removed:    {total_tables_removed}\n"
        f"  - Structured framework tables added:       {total_tables_added}\n"
        f"  - Practice exercise cards extracted:       {total_ex_added}"
    )


if __name__ == "__main__":
    main()
