#!/usr/bin/env python3
"""Export canon catalog, verified books, protocols, strategy, and 12 SVG diagrams into web/public/data with SHA-256 hashes for cache invalidation."""

from __future__ import annotations

import hashlib
import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "pipeline" / "manifest.json"
STATE_PATH = ROOT / "pipeline" / "state.json"
CATALOG_SRC_PATH = ROOT / "pipeline" / "sources_catalog.json"
ASSEMBLED_DIR = ROOT / "content" / "books-assembled"
PROTOCOLS_PATH = ROOT / "content" / "protocols" / "protocols.json"
STRATEGY_MD_PATH = ROOT / "SYNTHESIS_STRATEGY.md"
DIAGRAMS_SRC_DIR = ROOT / "docs" / "diagrams"

WEB_PUBLIC = ROOT / "web" / "public"
DATA_DIR = WEB_PUBLIC / "data"
BOOKS_OUT_DIR = DATA_DIR / "books"
DIAGRAMS_OUT_DIR = WEB_PUBLIC / "diagrams"


def sha256_short(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:12]


def write_hashed(
    path: Path, payload: object, file_hashes: dict[str, str], rel_key: str
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    path.write_bytes(raw)
    file_hashes[rel_key] = sha256_short(raw)


def parse_strategy_markdown() -> dict:
    raw = (
        STRATEGY_MD_PATH.read_text(encoding="utf-8")
        if STRATEGY_MD_PATH.exists()
        else ""
    )
    diagram_refs = (
        sorted(p.name for p in DIAGRAMS_SRC_DIR.glob("*.svg"))
        if DIAGRAMS_SRC_DIR.exists()
        else []
    )
    sections: list[dict] = []
    cur_title = "Overview"
    cur_lines: list[str] = []
    for line in raw.splitlines():
        if line.startswith("## "):
            if cur_lines:
                sections.append(
                    {"title": cur_title, "markdown": "\n".join(cur_lines).strip()}
                )
            cur_title = line[3:].strip()
            cur_lines = []
        else:
            cur_lines.append(line)
    if cur_lines:
        sections.append({"title": cur_title, "markdown": "\n".join(cur_lines).strip()})
    return {
        "title": "Unified 5-Stream Strategy & 12 Modular SVG Architecture",
        "diagrams": [
            {
                "filename": name,
                "title": re.sub(r"^\d+-", "", name)
                .replace(".svg", "")
                .replace("-", " ")
                .title(),
                "path": f"diagrams/{name}",
            }
            for name in diagram_refs
        ],
        "sections": sections,
    }


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    state_books = json.loads(STATE_PATH.read_text(encoding="utf-8")).get("books", {})
    src_catalog = (
        json.loads(CATALOG_SRC_PATH.read_text(encoding="utf-8")).get("books", {})
        if CATALOG_SRC_PATH.exists()
        else {}
    )

    BOOKS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    DIAGRAMS_OUT_DIR.mkdir(parents=True, exist_ok=True)

    # Clean stale book exports so removed books don't linger
    valid_book_files = set()
    file_hashes: dict[str, str] = {}

    catalog_books = []
    verified_count = 0
    for b in manifest["books"]:
        bid = b["id"]
        st = state_books.get(bid, {})
        cat_src = src_catalog.get(bid, {})
        assembled_path = ASSEMBLED_DIR / f"{bid}.json"

        book_hash = ""
        if assembled_path.exists() and st.get("status") == "verified":
            book_data = json.loads(assembled_path.read_text(encoding="utf-8"))
            out_file = BOOKS_OUT_DIR / f"{bid}.json"
            write_hashed(out_file, book_data, file_hashes, f"books/{bid}.json")
            book_hash = file_hashes[f"books/{bid}.json"]
            valid_book_files.add(out_file.name)
            verified_count += 1

        catalog_books.append(
            {
                "id": bid,
                "slug": b["slug"],
                "stream": b["stream"],
                "streamName": b["stream_name"],
                "subtheme": b["subtheme"],
                "tier": b["tier"],
                "priorityRank": b["priority_rank"],
                "title": b["title"],
                "author": b["author_or_translator"],
                "focus": b["focus_for_lay_liberation"],
                "bookClass": b["book_class"],
                "status": st.get("status", "pending"),
                "sourceMode": st.get("source_mode")
                or cat_src.get("sourceMode", "memory_only"),
                "estimatedOrigChars": b["estimated_orig_chars"],
                "minTargetChars": b["min_target_chars"],
                "contentChars": st.get("content_chars", 0),
                "actualChars": st.get("actual_chars", 0),
                "targetChapters": b["target_chapters"],
                "chaptersDone": len(st.get("chapters_done", [])),
                "contentHash": book_hash,
            }
        )

    for stale in BOOKS_OUT_DIR.glob("*.json"):
        if stale.name not in valid_book_files:
            stale.unlink()

    catalog_payload = {
        "totalBooks": len(catalog_books),
        "verifiedBooks": verified_count,
        "books": catalog_books,
    }
    write_hashed(
        DATA_DIR / "catalog.json", catalog_payload, file_hashes, "catalog.json"
    )

    protocols_payload = (
        json.loads(PROTOCOLS_PATH.read_text(encoding="utf-8"))
        if PROTOCOLS_PATH.exists()
        else {"protocols": []}
    )
    write_hashed(
        DATA_DIR / "protocols.json", protocols_payload, file_hashes, "protocols.json"
    )

    strategy_payload = parse_strategy_markdown()
    write_hashed(
        DATA_DIR / "strategy.json", strategy_payload, file_hashes, "strategy.json"
    )

    # Copy 12 SVG diagrams & compute aggregate hash
    diag_hasher = hashlib.sha256()
    if DIAGRAMS_SRC_DIR.exists():
        for svg in sorted(DIAGRAMS_SRC_DIR.glob("*.svg")):
            dest = DIAGRAMS_OUT_DIR / svg.name
            shutil.copy2(svg, dest)
            diag_hasher.update(svg.read_bytes())
    file_hashes["diagrams"] = diag_hasher.hexdigest()[:12]

    overall_hasher = hashlib.sha256()
    for k in sorted(file_hashes):
        overall_hasher.update(f"{k}:{file_hashes[k]}".encode())
    build_version = overall_hasher.hexdigest()[:16]

    version_payload = {
        "buildVersion": build_version,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "verifiedBooks": verified_count,
        "totalBooks": len(catalog_books),
        "files": file_hashes,
    }
    (DATA_DIR / "version.json").write_text(
        json.dumps(version_payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"Exported web data (buildVersion={build_version}): {len(catalog_books)} catalog items, "
        f"{verified_count} verified books, {len(protocols_payload.get('protocols', []))} protocols, "
        f"{len(strategy_payload['diagrams'])} SVGs -> {DATA_DIR}"
    )


if __name__ == "__main__":
    main()
