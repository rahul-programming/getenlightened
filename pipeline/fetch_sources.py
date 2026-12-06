#!/usr/bin/env python3
"""Download legal free open-access sources, clean text, split into structural chapters, and compute exact 30% targets."""

from __future__ import annotations

import argparse
import json
import math
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "pipeline" / "manifest.json"
STATE_PATH = ROOT / "pipeline" / "state.json"
CATALOG_PATH = ROOT / "pipeline" / "sources_catalog.json"
SOURCES_DIR = ROOT / "content" / "sources"

TARGET_CHAPTER_OVERRIDES: dict[str, int] = {
    "Y-21": 30,
    "Y-22": 32,
    "Y-16": 28,
    "Y-17": 28,
    "Y-19": 28,
    "KS-01": 16,
    "B-07": 72,
}

UA = "GetEnlightenedCanonResearch/1.0 (open-access scholarly compilation)"


def download_bytes(url: str, dest: Path, timeout: int = 45) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1000:
        return dest
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        dest.write_bytes(resp.read())
    return dest


def extract_pdf_text(pdf_path: Path) -> str:
    from pypdf import PdfReader

    reader = PdfReader(str(pdf_path))
    pages = []
    for i, page in enumerate(reader.pages, start=1):
        txt = page.extract_text() or ""
        pages.append(f"\n[PAGE {i}]\n{txt}")
    return "\n".join(pages)


def strip_gutenberg(raw: str) -> str:
    start_m = re.search(
        r"\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG.*?\*\*\*", raw, re.IGNORECASE
    )
    end_m = re.search(
        r"\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG", raw, re.IGNORECASE
    )
    if start_m:
        raw = raw[start_m.end() :]
    if end_m:
        raw = raw[: end_m.start()]
    return raw.strip()


def clean_text(raw: str) -> str:
    raw = raw.replace("\r\n", "\n").replace("\r", "\n")
    raw = re.sub(r"\n{3,}", "\n\n", raw)
    return raw.strip()


def fetch_suttacentral_uids(uids: list[str]) -> list[tuple[str, str]]:
    chunks: list[tuple[str, str]] = []
    for uid in uids:
        url = f"https://suttacentral.net/api/bilarasuttas/{urllib.parse.quote(uid)}/sujato"
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            trans = data.get("translation_text", {})
            keys = data.get("keys_order", list(trans.keys()))
            lines = [trans[k] for k in keys if trans.get(k)]
            text = "\n".join(lines).strip()
            if text:
                chunks.append((f"Sutta {uid.upper()}", text))
        except Exception as exc:
            print(f"  [warn] SuttaCentral fetch failed for {uid}: {exc}")
    return chunks


def fetch_suttacentral_nikaya(
    nikaya: str, target_chunks: int = 16
) -> list[tuple[str, str]]:
    """Fetch suttaplex list for a collection and download open Sujato translations cleanly."""
    url = f"https://suttacentral.net/api/suttaplex/{urllib.parse.quote(nikaya)}"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            items = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        print(f"  [warn] SuttaCentral nikaya failed {nikaya}: {exc}")
        return []

    uids: list[str] = []

    def collect(node):
        if isinstance(node, list):
            for x in node:
                collect(x)
        elif isinstance(node, dict):
            if node.get("type") == "leaf" and node.get("uid"):
                uids.append(node["uid"])
            for k in ("children",):
                if node.get(k):
                    collect(node[k])

    collect(items)
    # Limit initial massive Nikaya leaf fan-out cleanly or fetch all in sequence
    if not uids and nikaya in ("dhp", "ud", "snp", "thag", "thig"):
        uids = [nikaya]

    print(
        f"  SuttaCentral {nikaya}: found {len(uids)} leaf UIDs; fetching up to 160..."
    )
    all_parts = fetch_suttacentral_uids(uids[:160])
    if not all_parts:
        return []
    combined = [(u, t) for u, t in all_parts]
    if len(combined) <= target_chunks:
        return combined
    # Group evenly into target_chunks buckets
    per = math.ceil(len(combined) / target_chunks)
    grouped = []
    for i in range(0, len(combined), per):
        sl = combined[i : i + per]
        label = f"{sl[0][0]} – {sl[-1][0]}"
        body = "\n\n".join(f"### {u}\n{t}" for u, t in sl)
        grouped.append((label, body))
    return grouped


def split_into_chapters(
    text: str, target_chapters: int, book_id: str
) -> list[tuple[str, str]]:
    """Split text along structural chapter/book/sutra boundaries where detectable, else balanced paragraph blocks."""
    target_chapters = TARGET_CHAPTER_OVERRIDES.get(book_id, target_chapters)
    # Special clean boundary for Woods Y-21 / Mitra Y-19 / Rama Prasada
    if book_id in ("Y-21", "Y-16", "Y-17", "Y-19"):
        # Try finding BOOK FIRST..FOURTH or PADA markers
        markers = list(
            re.finditer(
                r"(?m)^(?:BOOK\s+(?:FIRST|SECOND|THIRD|FOURTH)|CHAPTER\s+[IVX0-9]+|P[ĀA]DA\s+[IVX0-9]+)\b.*$",
                text,
            )
        )
        # Deduplicate close TOC markers (only keep matches > 50k apart or past index 80k)
        body_markers = [m for m in markers if m.start() > 70000]
        filtered = []
        for m in body_markers:
            if not filtered or m.start() - filtered[-1].start() > 60000:
                filtered.append(m)
        if len(filtered) >= 3:
            sections = []
            intro = text[: filtered[0].start()].strip()
            if len(intro) > 5000:
                sections.append(("Introduction & Front Matter", intro))
            for idx, m in enumerate(filtered):
                end = (
                    filtered[idx + 1].start() if idx + 1 < len(filtered) else len(text)
                )
                sec_title = re.sub(r"\s+", " ", m.group(0)).strip()[:70]
                sections.append((sec_title, text[m.start() : end].strip()))
            # Subdivide large Book sections along Sutra headings ("Sutra I." or "1." / "[0-9]+") or paragraph boundaries to hit target_chapters
            out: list[tuple[str, str]] = []
            per_sec_target = max(1, round(target_chapters / len(sections)))
            for s_title, s_body in sections:
                if len(s_body) < 60000 or per_sec_target <= 1:
                    out.append((s_title, s_body))
                else:
                    n_sub = max(2, round((len(s_body) / len(text)) * target_chapters))
                    paras = s_body.split("\n\n")
                    chunk_sz = max(1, len(s_body) // n_sub)
                    cur, cur_len, part_idx = [], 0, 1
                    for p in paras:
                        cur.append(p)
                        cur_len += len(p) + 2
                        if cur_len >= chunk_sz and part_idx < n_sub:
                            out.append(
                                (f"{s_title} (Part {part_idx})", "\n\n".join(cur))
                            )
                            cur, cur_len = [], 0
                            part_idx += 1
                    if cur:
                        out.append((f"{s_title} (Part {part_idx})", "\n\n".join(cur)))
            return out

    # Generic chapter heading split
    chap_matches = list(
        re.finditer(
            r"(?im)^(?:chapter|book|discourse|letter|sutra|pada|section|part)\s+(?:[ivxlcdm]+|\d+)\b.*$",
            text,
        )
    )
    valid = []
    for m in chap_matches:
        if not valid or m.start() - valid[-1].start() > 4000:
            valid.append(m)

    if 4 <= len(valid) <= target_chapters + 8:
        sections = []
        if valid[0].start() > 4000:
            sections.append(
                ("Front Matter & Introduction", text[: valid[0].start()].strip())
            )
        for i, m in enumerate(valid):
            end = valid[i + 1].start() if i + 1 < len(valid) else len(text)
            sections.append(
                (
                    re.sub(r"\s+", " ", m.group(0)).strip()[:75],
                    text[m.start() : end].strip(),
                )
            )
        return sections

    # Fallback: clean paragraph-boundary chunking into target_chapters
    paras = [p for p in text.split("\n\n") if p.strip()]
    chunk_sz = max(1, len(text) // target_chapters)
    out = []
    cur, cur_len, idx = [], 0, 1
    for p in paras:
        cur.append(p)
        cur_len += len(p) + 2
        if cur_len >= chunk_sz and idx < target_chapters:
            out.append((f"Section {idx}", "\n\n".join(cur)))
            cur, cur_len = [], 0
            idx += 1
    if cur:
        out.append((f"Section {idx}", "\n\n".join(cur)))
    return out


def ensure_ia_ref_split(identifier: str, target_chapters: int) -> Path | None:
    """Download and split a standalone unrestricted Internet Archive identifier into _ia_refs/<identifier>."""
    ref_dir = SOURCES_DIR / "_ia_refs" / identifier
    sm_path = ref_dir / "source_manifest.json"
    if sm_path.exists():
        return ref_dir
    ref_dir.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(
        f"https://archive.org/metadata/{urllib.parse.quote(identifier)}",
        headers={"User-Agent": UA},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
    except (urllib.error.URLError, json.JSONDecodeError, OSError, ValueError):
        return None
    meta = data.get("metadata", {})
    if str(meta.get("access-restricted-item", "")).lower() == "true":
        return None
    files = data.get("files", [])
    txts = [
        f
        for f in files
        if f.get("name", "").endswith("_djvu.txt") or f.get("name", "").endswith(".txt")
    ]
    pdfs = [f for f in files if f.get("name", "").endswith(".pdf")]
    chosen = txts[0] if txts else (pdfs[0] if pdfs else None)
    if not chosen:
        return None
    dl_url = f"https://archive.org/download/{identifier}/{urllib.parse.quote(chosen['name'])}"
    raw_txt_path = ref_dir / "raw_source.txt"
    if not raw_txt_path.exists():
        if chosen["name"].endswith(".pdf"):
            pdf_p = ref_dir / "raw_source.pdf"
            download_bytes(dl_url, pdf_p)
            text = clean_text(extract_pdf_text(pdf_p))
        else:
            dl_p = ref_dir / "source.txt"
            download_bytes(dl_url, dl_p)
            text = clean_text(dl_p.read_text(encoding="utf-8", errors="replace"))
        raw_txt_path.write_text(text, encoding="utf-8")
    full_text = raw_txt_path.read_text(encoding="utf-8")
    chapters_list = split_into_chapters(full_text, target_chapters, identifier)
    chapters_meta = []
    for idx, (ctitle, cbody) in enumerate(chapters_list, start=1):
        fname = f"orig-ch-{idx:02d}.txt"
        (ref_dir / fname).write_text(cbody, encoding="utf-8")
        oc = len(cbody)
        chapters_meta.append(
            {
                "order": idx,
                "title": ctitle,
                "orig_chars": oc,
                "min_30pct_chars": math.ceil(oc * 0.30),
                "orig_file": fname,
            }
        )
    sm = {
        "id": f"IA:{identifier}",
        "sourceMode": "web_source",
        "provider": "internet_archive",
        "download_url": dl_url,
        "total_orig_chars": sum(c["orig_chars"] for c in chapters_meta),
        "min_30pct_chars": sum(c["min_30pct_chars"] for c in chapters_meta),
        "chapters": chapters_meta,
    }
    sm_path.write_text(json.dumps(sm, indent=2, ensure_ascii=False), encoding="utf-8")
    return ref_dir


def process_book_source(
    book: dict, cat_entry: dict, all_manifest: dict, all_catalog: dict
) -> dict | None:
    bid = book["id"]
    bdir = SOURCES_DIR / bid
    bdir.mkdir(parents=True, exist_ok=True)
    mode = cat_entry["sourceMode"]

    if mode == "memory_only":
        sm = {
            "id": bid,
            "sourceMode": "memory_only",
            "provider": cat_entry.get("provider"),
            "note": cat_entry.get("note", ""),
            "total_orig_chars": cat_entry.get(
                "est_real_chars", book["estimated_orig_chars"]
            ),
            "min_30pct_chars": math.ceil(
                cat_entry.get("est_real_chars", book["estimated_orig_chars"]) * 0.30
            ),
            "chapters": [],
        }
        (bdir / "source_manifest.json").write_text(
            json.dumps(sm, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        return sm

    if mode == "hybrid_grounded":
        # Resolve either ref_ids (manifest books) or direct ia_refs (public domain IA items)
        ref_ids = cat_entry.get("ref_ids", [])
        ia_refs = cat_entry.get("ia_refs", [])
        eff_chapters = TARGET_CHAPTER_OVERRIDES.get(
            bid, cat_entry.get("target_chapters", book["target_chapters"])
        )
        ref_dir: Path | None = None
        ref_label = ""

        for rid in ref_ids:
            ref_book = next((x for x in all_manifest["books"] if x["id"] == rid), None)
            ref_cat = all_catalog.get(rid)
            if (
                ref_book
                and ref_cat
                and not (SOURCES_DIR / rid / "source_manifest.json").exists()
            ):
                process_book_source(ref_book, ref_cat, all_manifest, all_catalog)
        if ref_ids:
            primary_rid = ref_ids[0]
            if (SOURCES_DIR / primary_rid / "source_manifest.json").exists():
                ref_dir = SOURCES_DIR / primary_rid
                ref_label = primary_rid
        if ref_dir is None and ia_refs:
            ref_dir = ensure_ia_ref_split(ia_refs[0], eff_chapters)
            ref_label = f"IA:{ia_refs[0]}"

        chapters_meta = []
        if ref_dir and (ref_dir / "source_manifest.json").exists():
            ref_sm = json.loads(
                (ref_dir / "source_manifest.json").read_text(encoding="utf-8")
            )
            est_total = max(
                cat_entry.get("est_real_chars", ref_sm["total_orig_chars"]),
                ref_sm["total_orig_chars"],
            )
            scale = est_total / max(ref_sm["total_orig_chars"], 1)
            for idx, rch in enumerate(ref_sm["chapters"], start=1):
                src_txt = (ref_dir / rch["orig_file"]).read_text(encoding="utf-8")
                out_name = f"orig-ch-{idx:02d}.txt"
                (bdir / out_name).write_text(src_txt, encoding="utf-8")
                scaled_orig = int(rch["orig_chars"] * scale)
                chapters_meta.append(
                    {
                        "order": idx,
                        "title": rch["title"],
                        "orig_chars": scaled_orig,
                        "primary_ref_chars": rch["orig_chars"],
                        "min_30pct_chars": math.ceil(scaled_orig * 0.30),
                        "orig_file": out_name,
                        "ref_source": ref_label,
                    }
                )
        total_orig = sum(c["orig_chars"] for c in chapters_meta) or cat_entry.get(
            "est_real_chars", book["estimated_orig_chars"]
        )
        total_30 = sum(c["min_30pct_chars"] for c in chapters_meta) or math.ceil(
            total_orig * 0.30
        )
        sm = {
            "id": bid,
            "sourceMode": "hybrid_grounded",
            "provider": cat_entry.get("provider"),
            "ref_ids": ref_ids,
            "ia_refs": ia_refs,
            "note": cat_entry.get("note", ""),
            "total_orig_chars": total_orig,
            "min_30pct_chars": total_30,
            "chapters": chapters_meta,
        }
        (bdir / "source_manifest.json").write_text(
            json.dumps(sm, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        return sm

    # Pure web_source
    prov = cat_entry.get("provider")
    fmt = cat_entry.get("format")
    chapters_list: list[tuple[str, str]] = []

    if prov == "suttacentral":
        if cat_entry.get("uids"):
            chapters_list = fetch_suttacentral_uids(cat_entry["uids"])
        elif cat_entry.get("nikaya"):
            chapters_list = fetch_suttacentral_nikaya(
                cat_entry["nikaya"], book["target_chapters"]
            )
        if chapters_list:
            (bdir / "raw_source.txt").write_text(
                "\n\n".join(f"== {t} ==\n{c}" for t, c in chapters_list),
                encoding="utf-8",
            )
    elif prov == "internet_archive_multi":
        urls = cat_entry.get("download_urls", [])
        if not urls:
            return None
        raw_txt_path = bdir / "raw_source.txt"
        if not raw_txt_path.exists():
            vol_texts = []
            for v_idx, u in enumerate(urls, start=1):
                vol_p = bdir / f"source-vol-{v_idx}.txt"
                download_bytes(u, vol_p)
                vol_texts.append(
                    f"=== VOLUME {v_idx} ===\n"
                    + clean_text(vol_p.read_text(encoding="utf-8", errors="replace"))
                )
            raw_txt_path.write_text("\n\n".join(vol_texts), encoding="utf-8")
        full_text = raw_txt_path.read_text(encoding="utf-8")
        eff_ch = TARGET_CHAPTER_OVERRIDES.get(
            bid, cat_entry.get("target_chapters", book["target_chapters"])
        )
        chapters_list = split_into_chapters(full_text, eff_ch, bid)
    else:
        dl_url = cat_entry.get("download_url")
        if not dl_url:
            return None
        raw_txt_path = bdir / "raw_source.txt"
        if not raw_txt_path.exists():
            if fmt == "pdf":
                pdf_p = bdir / "raw_source.pdf"
                download_bytes(dl_url, pdf_p)
                text = clean_text(extract_pdf_text(pdf_p))
            else:
                dl_p = bdir / "source.txt"
                download_bytes(dl_url, dl_p)
                text = dl_p.read_text(encoding="utf-8", errors="replace")
                if prov == "project_gutenberg":
                    text = strip_gutenberg(text)
                text = clean_text(text)
            raw_txt_path.write_text(text, encoding="utf-8")
        full_text = raw_txt_path.read_text(encoding="utf-8")
        chapters_list = split_into_chapters(full_text, book["target_chapters"], bid)

    if not chapters_list:
        return None

    chapters_meta = []
    for idx, (ctitle, cbody) in enumerate(chapters_list, start=1):
        fname = f"orig-ch-{idx:02d}.txt"
        (bdir / fname).write_text(cbody, encoding="utf-8")
        oc = len(cbody)
        chapters_meta.append(
            {
                "order": idx,
                "title": ctitle,
                "orig_chars": oc,
                "min_30pct_chars": math.ceil(oc * 0.30),
                "orig_file": fname,
            }
        )

    total_orig = sum(c["orig_chars"] for c in chapters_meta)
    total_30 = sum(c["min_30pct_chars"] for c in chapters_meta)
    sm = {
        "id": bid,
        "sourceMode": "web_source",
        "provider": prov,
        "download_url": cat_entry.get("download_url", ""),
        "note": cat_entry.get("note", ""),
        "total_orig_chars": total_orig,
        "min_30pct_chars": total_30,
        "chapters": chapters_meta,
    }
    (bdir / "source_manifest.json").write_text(
        json.dumps(sm, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return sm


def sync_manifest_targets(manifest: dict, state: dict) -> None:
    for b in manifest["books"]:
        sm_path = SOURCES_DIR / b["id"] / "source_manifest.json"
        if not sm_path.exists():
            continue
        sm = json.loads(sm_path.read_text(encoding="utf-8"))
        b["source_mode"] = sm["sourceMode"]
        b["estimated_orig_chars"] = sm["total_orig_chars"]
        b["min_target_chars"] = sm["min_30pct_chars"]
        if sm.get("chapters"):
            b["target_chapters"] = len(sm["chapters"])
        st = state["books"].get(b["id"], {})
        st["source_mode"] = sm["sourceMode"]
        st["min_target_chars"] = sm["min_30pct_chars"]
        st["target_chapters"] = b["target_chapters"]
        state["books"][b["id"]] = st

    MANIFEST_PATH.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    STATE_PATH.write_text(
        json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ids", nargs="*", help="Specific Book IDs to fetch")
    parser.add_argument("--tier", type=int, default=0, help="Fetch all books in tier N")
    parser.add_argument("--all", action="store_true")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8")).get("books", {})

    selected = []
    if args.ids:
        wanted = {x.upper() for x in args.ids}
        selected = [b for b in manifest["books"] if b["id"] in wanted]
    elif args.tier:
        selected = [b for b in manifest["books"] if b["tier"] == args.tier]
    elif args.all:
        selected = manifest["books"]

    for b in selected:
        bid = b["id"]
        cat = catalog.get(bid)
        if not cat:
            print(
                f"[SKIP] {bid}: not in sources_catalog.json (run discover_sources.py first)"
            )
            continue
        try:
            sm = process_book_source(b, cat, manifest, catalog)
            if sm:
                print(
                    f"[FETCHED] {bid:5s} ({sm['sourceMode']:15s}): {len(sm['chapters']):2d} chapters, orig={sm['total_orig_chars']:,} chars, 30%_min={sm['min_30pct_chars']:,} chars"
                )
        except Exception as exc:
            print(f"[ERR] {bid}: {exc}")

    sync_manifest_targets(manifest, state)


if __name__ == "__main__":
    main()
