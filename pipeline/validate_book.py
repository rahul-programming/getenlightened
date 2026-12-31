#!/usr/bin/env python3
"""Validate chunked book data against >=30% faithful original-content threshold, zero fluff, and cross-stream parallels."""

from __future__ import annotations

import argparse
import json
import math
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "pipeline" / "manifest.json"
STATE_PATH = ROOT / "pipeline" / "state.json"
CATALOG_PATH = ROOT / "pipeline" / "sources_catalog.json"
SOURCES_DIR = ROOT / "content" / "sources"
BOOKS_DATA_DIR = ROOT / "content" / "books-data"
ASSEMBLED_DIR = ROOT / "content" / "books-assembled"

VALID_DIAGRAM_TYPES = {"cycle", "flow", "matrix", "comparison", "timeline"}
BANNED_FLUFF_PHRASES = (
    "checking slack",
    "on slack",
    "slack message",
    "doomscroll",
    "iphone",
    "2h weekday",
    "6h weekend",
    "2-hour weekday",
    "6-hour weekend",
    "before opening email",
    "coffee with a",
)


def count_substantive_chars(obj) -> int:
    """Count characters across substantive prose/conceptual fields only (excluding metadata keys)."""
    if isinstance(obj, str):
        return len(obj.strip())
    if isinstance(obj, list):
        return sum(count_substantive_chars(x) for x in obj)
    if isinstance(obj, dict):
        skip_keys = {
            "id",
            "type",
            "color",
            "slug",
            "bookId",
            "stream",
            "streamName",
            "coverEmoji",
            "coverColor",
            "diagramType",
            "order",
            "tier",
            "bookClass",
        }
        return sum(
            count_substantive_chars(v) for k, v in obj.items() if k not in skip_keys
        )
    return 0


def validate_diagram(diagram: dict, ch_label: str) -> list[str]:
    errs: list[str] = []
    if not isinstance(diagram, dict):
        return [f"{ch_label}: missing diagram object"]
    dtype = diagram.get("type")
    if dtype not in VALID_DIAGRAM_TYPES:
        errs.append(f"{ch_label}: invalid diagram.type={dtype!r}")
        return errs
    if not diagram.get("title"):
        errs.append(f"{ch_label}: diagram missing title")
    if dtype in ("cycle", "flow", "timeline") and len(diagram.get("nodes", [])) < 3:
        errs.append(f"{ch_label}: {dtype} diagram needs >= 3 nodes")
    if dtype == "matrix" and len(diagram.get("quadrants", [])) != 4:
        errs.append(f"{ch_label}: matrix diagram needs 4 quadrants")
    if dtype == "comparison":
        comp = diagram.get("comparison", {})
        if not comp.get("sideA") or not comp.get("sideB"):
            errs.append(f"{ch_label}: comparison diagram needs sideA and sideB")
    return errs


def count_mindmap_nodes(node: dict) -> int:
    if not isinstance(node, dict):
        return 0
    return 1 + sum(count_mindmap_nodes(c) for c in node.get("children", []))


def load_source_info(bid: str) -> tuple[dict | None, dict]:
    sm_path = SOURCES_DIR / bid / "source_manifest.json"
    sm = json.loads(sm_path.read_text(encoding="utf-8")) if sm_path.exists() else None
    cat = {}
    if CATALOG_PATH.exists():
        cat = (
            json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
            .get("books", {})
            .get(bid, {})
        )
    return sm, cat


def validate_one(book_meta: dict, state_books: dict) -> tuple[bool, list[str], dict]:
    bid = book_meta["id"]
    book_dir = BOOKS_DATA_DIR / bid
    src_manifest, cat_info = load_source_info(bid)
    src_mode = (
        src_manifest.get("sourceMode")
        if src_manifest
        else cat_info.get("sourceMode", book_meta.get("source_mode", "memory_only"))
    )
    errors: list[str] = []

    meta_file = book_dir / "meta.json"
    extras_file = book_dir / "extras.json"
    ch_files = sorted(book_dir.glob("ch-*.json")) if book_dir.exists() else []

    meta = None
    if meta_file.exists():
        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"meta.json: invalid JSON ({exc})")

    extras = None
    if extras_file.exists():
        try:
            extras = json.loads(extras_file.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"extras.json: invalid JSON ({exc})")

    chapters: list[dict] = []
    for cf in ch_files:
        try:
            chapters.append(json.loads(cf.read_text(encoding="utf-8")))
        except Exception as exc:
            errors.append(f"{cf.name}: invalid JSON ({exc})")

    chapters.sort(key=lambda c: int(c.get("order", 0)))

    if not meta:
        errors.append("missing meta.json")
    else:
        ops = meta.get("onePageSummary", {})
        if len(ops.get("executiveSummary", "")) < 1500:
            errors.append("executiveSummary < 1500 chars")
        if len(ops.get("keyPillars", [])) < 4:
            errors.append("keyPillars < 4")
        if len(ops.get("strengths", [])) < 3:
            errors.append("strengths < 3")
        if len(ops.get("internalTensionsAndDebates", [])) < 3:
            errors.append("internalTensionsAndDebates < 3")
        if not meta.get("crossStreamSynthesis"):
            errors.append("missing crossStreamSynthesis")
        if not meta.get("neutralAwarenessFraming"):
            errors.append("missing neutralAwarenessFraming")

    target_ch = book_meta["target_chapters"]
    if len(chapters) < target_ch:
        errors.append(f"chapters={len(chapters)}/{target_ch}")

    src_chapters = {
        int(c["order"]): c for c in (src_manifest or {}).get("chapters", [])
    }
    total_orig_chars = (
        int(src_manifest["total_orig_chars"])
        if src_manifest and src_manifest.get("total_orig_chars")
        else int(book_meta["estimated_orig_chars"])
    )
    default_ch_orig = round(total_orig_chars / max(target_ch, 1))

    enriched_chapters: list[dict] = []
    total_gen_content_chars = 0
    for idx, ch in enumerate(chapters, start=1):
        clabel = f"ch-{idx:02d}"
        order = int(ch.get("order", idx))
        content = ch.get("content", "").strip()
        src_ch = src_chapters.get(order)
        ch_orig = int(src_ch["orig_chars"]) if src_ch else default_ch_orig
        ch_min_30 = (
            int(src_ch["min_30pct_chars"]) if src_ch else math.ceil(ch_orig * 0.30)
        )

        if len(content) < ch_min_30:
            errors.append(
                f"{clabel}: content {len(content):,} < 30% floor {ch_min_30:,} chars (orig={ch_orig:,})"
            )
        lower_blob = content.lower()
        for bad in BANNED_FLUFF_PHRASES:
            if bad in lower_blob:
                errors.append(
                    f"{clabel}: banned fluff/unsolicited schedule phrase {bad!r}"
                )
        if not ch.get("sectionScope"):
            errors.append(f"{clabel}: missing sectionScope")
        if len(ch.get("keyTerms", [])) < 2:
            errors.append(f"{clabel}: keyTerms < 2")
        if len(ch.get("crossStreamParallels", [])) < 2:
            errors.append(f"{clabel}: crossStreamParallels < 2")
        if not ch.get("keyTakeaway"):
            errors.append(f"{clabel}: missing keyTakeaway")
        errors.extend(validate_diagram(ch.get("diagram"), clabel))

        gen_total = count_substantive_chars(ch)
        total_gen_content_chars += len(content)
        basis = (
            (src_ch or {}).get("orig_basis")
            or (src_manifest or {}).get("orig_basis")
            or ("measured_web_source" if src_ch else "calibrated_page_estimate")
        )
        enriched_chapters.append(
            {
                **ch,
                "origChars": ch_orig,
                "minTargetChars": ch_min_30,
                "generatedContentChars": len(content),
                "generatedTotalChars": gen_total,
                "pctOfOriginal": round((len(content) / max(ch_orig, 1)) * 100, 1),
                "origBasis": basis,
            }
        )

    if not extras:
        errors.append("missing extras.json")
    else:
        if len(extras.get("ideaCards", [])) < 16:
            errors.append(f"ideaCards={len(extras.get('ideaCards', []))} < 16")
        mm_count = count_mindmap_nodes(extras.get("mindMap", {}))
        if mm_count < 25:
            errors.append(f"mindMap nodes={mm_count} < 25")

    assembled = {}
    actual_chars = 0
    if meta or enriched_chapters or extras:
        assembled = {
            "id": bid,
            "slug": book_meta["slug"],
            "stream": book_meta["stream"],
            "streamName": book_meta["stream_name"],
            "subtheme": book_meta["subtheme"],
            "tier": book_meta["tier"],
            "title": book_meta["title"],
            "author": book_meta["author_or_translator"],
            "bookClass": book_meta["book_class"],
            "sourceMode": src_mode,
            "sourceProvider": (src_manifest or cat_info or {}).get(
                "provider", "memory_only"
            ),
            "sourceNote": (src_manifest or cat_info or {}).get("note", ""),
            "estimatedOrigChars": total_orig_chars,
            "minTargetChars": book_meta["min_target_chars"],
            **(meta or {}),
            "blinks": enriched_chapters,
            **(extras or {}),
        }
        actual_chars = count_substantive_chars(assembled)
        assembled["actualChars"] = actual_chars
        assembled["contentChars"] = total_gen_content_chars
        assembled["pctOfOriginal"] = round(
            (total_gen_content_chars / max(total_orig_chars, 1)) * 100, 1
        )
        assembled["totalPctOfOriginal"] = round(
            (actual_chars / max(total_orig_chars, 1)) * 100, 1
        )

    if total_gen_content_chars < book_meta["min_target_chars"]:
        errors.append(
            f"content_chars={total_gen_content_chars:,} < min_30pct={book_meta['min_target_chars']:,}"
        )

    passed = len(errors) == 0
    done_ch_nums = [int(c.get("order", 0)) for c in enriched_chapters if c.get("order")]
    now_iso = datetime.now(timezone.utc).isoformat()

    if passed:
        ASSEMBLED_DIR.mkdir(parents=True, exist_ok=True)
        out_json = ASSEMBLED_DIR / f"{bid}.json"
        out_json.write_text(
            json.dumps(assembled, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        status = "verified"
    elif meta or enriched_chapters or extras:
        status = "in_progress"
    else:
        status = "pending"

    state_books[bid] = {
        **state_books.get(bid, {}),
        "id": bid,
        "source_mode": src_mode,
        "status": status,
        "meta_done": bool(meta),
        "chapters_done": done_ch_nums,
        "extras_done": bool(extras),
        "actual_chars": actual_chars,
        "content_chars": total_gen_content_chars,
        "min_target_chars": book_meta["min_target_chars"],
        "target_chapters": target_ch,
        "html_path": f"books/{book_meta['slug']}.html" if passed else "",
        "updated_at": now_iso,
        "notes": "; ".join(errors[:6]),
    }

    return passed, errors, assembled


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("book_ids", nargs="*", help="Book IDs (e.g. Y-22) or --all")
    parser.add_argument(
        "--all", action="store_true", help="Validate all books with disk data"
    )
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    by_id = {b["id"]: b for b in manifest["books"]}

    targets = []
    if args.all:
        for b in manifest["books"]:
            if (BOOKS_DATA_DIR / b["id"]).exists() or state["books"][b["id"]][
                "status"
            ] != "pending":
                targets.append(b["id"])
    else:
        targets = [x.upper() for x in args.book_ids]

    all_ok = True
    for bid in targets:
        if bid not in by_id:
            print(f"[ERROR] Unknown ID: {bid}")
            all_ok = False
            continue
        ok, errs, assembled = validate_one(by_id[bid], state["books"])
        pct = assembled.get("pctOfOriginal", 0)
        cchars = assembled.get("contentChars", 0)
        tchars = assembled.get("actualChars", 0)
        if ok:
            print(
                f"[PASS] {bid} ({assembled.get('sourceMode', 'memory_only')}): "
                f"{cchars:,} prose chars ({pct}% of {assembled.get('estimatedOrigChars', 0):,}; "
                f"total={tchars:,}) across {len(assembled['blinks'])} chapters"
            )
        else:
            all_ok = False
            print(
                f"[INCOMPLETE] {bid}: prose={cchars:,}/{by_id[bid]['min_target_chars']:,} chars "
                f"-> {', '.join(errs)}"
            )

    state["updated_at"] = datetime.now(timezone.utc).isoformat()
    STATE_PATH.write_text(
        json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
