#!/usr/bin/env python3
"""Parse TEXTS_AND_COMMENTARIES.md into pipeline/manifest.json (>=30% target) and initialize pipeline/state.json."""

from __future__ import annotations

import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CANON_MD = ROOT / "TEXTS_AND_COMMENTARIES.md"
MANIFEST_PATH = ROOT / "pipeline" / "manifest.json"
STATE_PATH = ROOT / "pipeline" / "state.json"

STREAM_META = {
    "Y": ("yoga", "Yoga"),
    "T": ("tantra", "Tantra"),
    "KS": ("kashmir-shaivism", "Kashmir Shaivism"),
    "B": ("buddhism", "Buddhism"),
    "S": ("stoicism", "Stoicism"),
}

TIER_1_IDS = {
    "Y-32",
    "Y-22",
    "Y-45",
    "Y-49",
    "T-34",
    "T-26",
    "T-63",
    "KS-01",
    "KS-28",
    "KS-29",
    "B-01",
    "B-07",
    "B-12",
    "B-51",
    "B-64",
    "S-01",
    "S-04",
    "S-09",
    "S-55",
}

TIER_2_IDS = {
    "Y-02",
    "Y-03",
    "Y-09",
    "Y-48",
    "Y-50",
    "Y-62",
    "T-12",
    "T-13",
    "T-15",
    "T-51",
    "T-55",
    "T-60",
    "KS-13",
    "KS-21",
    "KS-32",
    "KS-35",
    "KS-36",
    "B-03",
    "B-46",
    "B-52",
    "B-53",
    "B-59",
    "B-66",
    "B-70",
    "B-72",
    "S-08",
    "S-15",
    "S-23",
    "S-29",
    "S-30",
    "S-51",
}

ENCYCLOPEDIC_IDS = {
    "Y-01",
    "Y-02",
    "Y-05",
    "Y-08",
    "KS-33",
    "KS-34",
    "B-02",
    "B-03",
    "B-04",
    "B-05",
    "B-27",
    "B-44",
    "B-57",
    "T-57",
    "T-58",
    "T-61",
}

SCHOLARLY_500_800P_IDS = {
    "Y-16",
    "Y-19",
    "Y-20",
    "Y-21",
    "Y-22",
    "Y-33",
    "Y-48",
    "Y-67",
    "Y-68",
    "T-24",
    "T-34",
    "KS-04",
    "KS-56",
    "KS-57",
    "B-01",
    "B-38",
    "B-46",
    "S-01",
    "S-02",
    "S-08",
    "S-16",
    "S-41",
    "S-44",
}

CONCISE_KEYWORDS = (
    "ātmabodha",
    "atmabodha",
    "dṛg-dṛśya",
    "aparokṣānubhūti",
    "who am i",
    "ulladu",
    "nārada bhakti",
    "bodhapañcadaśikā",
    "parāprāveśikā",
    "spandasandoha",
    "vātūlanātha",
    "pratyabhijñāhṛdayam",
    "heart sutra",
    "diamond sutra",
    "xīnxīn míng",
    "platform sutra",
    "dhammapada",
    "sutta",
    "suttas",
    "hymn to zeus",
    "hierocles",
    "lessons in stoicism",
    "manual of reformed",
    "art of living",
    "bhāvopahāra",
    "karpūrādistotram",
    "dakṣiṇāmūrti",
    "kāmakalāvilāsa",
    "paraśurāma",
    "ribhu",
    "avadhūta",
    "aṣṭāvakra",
    "ashtavakra",
    "siddhitrayī",
    "paramārthasāra",
    "spanda kārikās",
    "śiva sūtras",
    "śivastotrāvalī",
    "sivastotravali",
    "radiance sutras",
    "recognition sutras",
)


def slugify(text: str) -> str:
    ascii_text = (
        unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    )
    clean = re.sub(r"[^a-zA-Z0-9\s-]", "", ascii_text.lower())
    clean = re.sub(r"[\s_-]+", "-", clean).strip("-")
    return clean[:55] or "work"


def classify_work(book_id: str, title: str, _focus: str) -> tuple[str, int, int, int]:
    """Return (book_class, estimated_orig_chars, min_target_chars_30pct, target_chapters)."""
    title_l = title.lower()
    if book_id in ENCYCLOPEDIC_IDS:
        est = 1_500_000
        return ("encyclopedic_canon", est, 450_000, 42)
    if book_id in SCHOLARLY_500_800P_IDS:
        est = 1_200_000  # 500-800p scholarly commentary / critical translation
        return ("scholarly_monograph_500_800p", est, 360_000, 38)
    if any(k in title_l for k in CONCISE_KEYWORDS) and "suttanipāta" not in title_l:
        est = 150_000  # root scripture + classical/modern commentary
        return ("concise_scripture", est, 45_000, 10)
    est = 325_000  # standard 250-350+ page volume / translation + commentary
    return ("standard_book", est, 97_500, 15)


def parse_canon() -> list[dict]:
    lines = CANON_MD.read_text(encoding="utf-8").splitlines()
    current_subtheme = "General"
    entries: list[dict] = []

    row_re = re.compile(
        r"^\|\s*`((?:Y|T|KS|B|S)-\d+)`\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(.*?)\s*\|?$"
    )
    sub_re = re.compile(r"^###\s+(?:\d+[A-Z]?\s*[·.]\s*)?(.*)$")

    for line in lines:
        sm = sub_re.match(line.strip())
        if sm:
            current_subtheme = sm.group(1).strip()
            continue
        rm = row_re.match(line.strip())
        if not rm:
            continue
        book_id, raw_title, raw_author, raw_focus, raw_notes = rm.groups()
        prefix = book_id.split("-")[0]
        stream_slug, stream_name = STREAM_META[prefix]
        title = re.sub(r"\*\*", "", raw_title).strip()
        author = re.sub(r"\*\*", "", raw_author).strip()
        focus = raw_focus.strip()
        editions = raw_notes.strip()

        if book_id in TIER_1_IDS:
            tier = 1
        elif book_id in TIER_2_IDS:
            tier = 2
        else:
            tier = 3

        book_class, est_chars, min_30_chars, target_chapters = classify_work(
            book_id, title, focus
        )
        entries.append(
            {
                "id": book_id,
                "slug": f"{book_id.lower()}-{slugify(title)}",
                "stream": stream_slug,
                "stream_name": stream_name,
                "subtheme": current_subtheme,
                "tier": tier,
                "title": title,
                "author_or_translator": author,
                "focus_for_lay_liberation": focus,
                "editions_and_notes": editions,
                "book_class": book_class,
                "estimated_orig_chars": est_chars,
                "min_target_chars": min_30_chars,
                "target_chapters": target_chapters,
            }
        )

    by_tier_stream: dict[tuple[int, str], list[dict]] = {}
    stream_order = ["yoga", "tantra", "kashmir-shaivism", "buddhism", "stoicism"]
    for item in entries:
        by_tier_stream.setdefault((item["tier"], item["stream"]), []).append(item)

    rank = 1
    for tier in (1, 2, 3):
        buckets = {s: list(by_tier_stream.get((tier, s), [])) for s in stream_order}
        while any(buckets.values()):
            for s in stream_order:
                if buckets[s]:
                    obj = buckets[s].pop(0)
                    obj["priority_rank"] = rank
                    rank += 1

    entries.sort(key=lambda x: x["priority_rank"])
    return entries


def main() -> None:
    entries = parse_canon()
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(
        json.dumps(
            {
                "version": 2,
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "total_books": len(entries),
                "min_depth_rule": ">=30% faithful chapter-wise content from original book & commentaries + cross-stream parallels (no fluff, no unsolicited suggestions)",
                "awareness_style": "neutral_first_person_awareness",
                "books": entries,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    existing_state = {}
    if STATE_PATH.exists():
        existing_state = json.loads(STATE_PATH.read_text(encoding="utf-8")).get(
            "books", {}
        )

    state_books = {}
    for b in entries:
        bid = b["id"]
        prev = existing_state.get(bid, {})
        state_books[bid] = {
            "id": bid,
            "priority_rank": b["priority_rank"],
            "stream": b["stream"],
            "tier": b["tier"],
            "status": prev.get("status", "pending"),
            "meta_done": prev.get("meta_done", False),
            "chapters_done": prev.get("chapters_done", []),
            "extras_done": prev.get("extras_done", False),
            "actual_chars": prev.get("actual_chars", 0),
            "min_target_chars": b["min_target_chars"],
            "target_chapters": b["target_chapters"],
            "html_path": prev.get("html_path", ""),
            "updated_at": prev.get("updated_at", ""),
            "notes": prev.get("notes", ""),
        }

    STATE_PATH.write_text(
        json.dumps(
            {
                "version": 2,
                "updated_at": datetime.now(timezone.utc).isoformat(),
                "books": state_books,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print(
        f"Manifest v2 initialized: {len(entries)} books at >=30% target. T1={sum(1 for b in entries if b['tier'] == 1)}, T2={sum(1 for b in entries if b['tier'] == 2)}, T3={sum(1 for b in entries if b['tier'] == 3)}"
    )


if __name__ == "__main__":
    main()
