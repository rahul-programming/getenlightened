#!/usr/bin/env python3
"""Discover free, unrestricted legal web sources across Internet Archive, SuttaCentral, and Project Gutenberg."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "pipeline" / "manifest.json"
CATALOG_PATH = ROOT / "pipeline" / "sources_catalog.json"

UA = "GetEnlightenedCanonResearch/1.0 (open-access scholarly compilation)"

# Curated verified open-access identifiers (unrestricted public-domain / CC0 / author-free)
CURATED_SOURCES: dict[str, dict] = {
    # Yoga
    "Y-01": {
        "provider": "ia",
        "identifier": "ThePrincipalUpanishads",
        "note": "Radhakrishnan public/open IA scan check",
    },
    "Y-07": {
        "provider": "ia",
        "identifier": "TheYogaUpanishads",
        "note": "T.R. Srinivasa Ayyangar Adyar Library",
    },
    "Y-16": {
        "provider": "ia",
        "identifier": "PatanjalisYogaSutraswithTheCommentaryOfVyasaAndTheGlossOfVachaspatiMisraRamaPrasadTranslation",
        "note": "Rama Prasada 1912 Vyasa + Vacaspati",
    },
    "Y-17": {
        "provider": "ia",
        "identifier": "PatanjalisYogaSutraswithTheCommentaryOfVyasaAndTheGlossOfVachaspatiMisraRamaPrasadTranslation",
        "note": "Rama Prasada 1912 Tattvavaisaradi",
    },
    "Y-19": {
        "provider": "ia",
        "identifier": "yogasutrasofpantanjalicommentarybhojarajendralalmitraasiaticsociety1883_202003_875_a",
        "note": "Rajendralal Mitra 1883 Bhoja Rajamartanda",
    },
    "Y-21": {
        "provider": "ia",
        "identifier": "yogasystemofpata00wooduoft",
        "note": "J.H. Woods 1914 Harvard Oriental Series",
    },
    "Y-22": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Edwin Bryant 2009 copyrighted 500-800p volume; Memory-Only Mode (1.2M -> 360k across 38 chapters) + search_web verification",
    },
    "Y-27": {
        "provider": "ia",
        "identifier": "wcqh_raja-yoga-patanjali-yoga-aphorisms-by-swami-vivekananda-english-and-sanskri",
        "note": "Swami Vivekananda Raja Yoga Advaita Ashrama",
    },
    "Y-32": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Eknath Easwaran copyrighted; Memory-Only Mode + search_web verification",
    },
    "Y-33": {
        "provider": "ia",
        "identifier": "in.ernet.dli.2015.188915",
        "note": "Alladi Mahadeva Sastry 1897 Adi Sankara Bhagavad Gita Bhashya complete English PD",
    },
    "Y-45": {
        "provider": "ia",
        "identifier": "ashtavakra-gita-by-swami-nityaswarupananda",
        "note": "Swami Nityaswarupananda Ashtavakra Gita",
    },
    "Y-46": {
        "provider": "ia",
        "identifier": "avadhutagitaofda00datt",
        "note": "Avadhuta Gita check",
    },
    "Y-48": {
        "provider": "ia",
        "identifier": "TheConciseYogaVasistha",
        "note": "Swami Venkatesananda check",
    },
    "Y-49": {
        "provider": "ia",
        "identifier": "WhoAmI-English",
        "note": "Ramana Maharshi Who Am I",
    },
    "Y-51": {
        "provider": "ia",
        "identifier": "dli.bengal.10689.15997",
        "note": "Swami Vivekananda Karma-Yoga 1st ed PD",
    },
    "Y-60": {
        "provider": "ia",
        "identifier": "gorakhnathandkanphatayogisgeorgewestonbriggs_202003",
        "note": "Briggs Gorakhnath check",
    },
    "Y-62": {
        "provider": "ia",
        "identifier": "HathaYogaPradipika",
        "note": "Hatha Yoga Pradipika public scan check",
    },
    # Tantra
    "T-09": {
        "provider": "ia",
        "identifier": "kaulajnananirnaya",
        "note": "P.C. Bagchi Kaulajnananirnaya check",
    },
    "T-12": {
        "provider": "ia",
        "identifier": "kularnavatantra00arthuravalon",
        "note": "Arthur Avalon Kularnava check",
    },
    "T-13": {
        "provider": "ia",
        "identifier": "mahanirvanatantr00aval",
        "note": "Arthur Avalon Mahanirvana Tantra",
    },
    "T-22": {
        "provider": "ia",
        "identifier": "lalitasahasranam00anan",
        "note": "Ananthakrishna Sastry Bhaskararaya",
    },
    "T-26": {
        "provider": "ia",
        "identifier": "tripurarahasyaramanandasaraswathi_202004_485_z",
        "note": "Tripura Rahasya Sri Ramanasramam",
    },
    "T-28": {
        "provider": "ia",
        "identifier": "hymntokali00wood",
        "note": "Karpuradistotram Woodroffe check",
    },
    "T-29": {
        "provider": "ia",
        "identifier": "dakshinamurtisto00sank",
        "note": "Alladi Mahadeva Sastry Dakshinamurti",
    },
    "T-30": {
        "provider": "ia",
        "identifier": "serpentpowerbein00wood",
        "note": "Arthur Avalon The Serpent Power",
    },
    "T-31": {
        "provider": "ia",
        "identifier": "shaktiandshakta00wooduoft",
        "note": "Arthur Avalon Shakti and Shakta",
    },
    "T-32": {
        "provider": "ia",
        "identifier": "garlandofletters00wood",
        "note": "Arthur Avalon Garland of Letters",
    },
    "T-33": {
        "provider": "ia",
        "identifier": "principlesoftant01aval",
        "note": "Arthur Avalon Principles of Tantra",
    },
    "T-34": {
        "provider": "memory_only",
        "est_real_chars": 780000,
        "target_chapters": 16,
        "note": "Christopher Wallis 2013 Tantra Illuminated (copyrighted; use memory_only)",
    },
    "T-63": {
        "provider": "memory_only",
        "est_real_chars": 360000,
        "target_chapters": 12,
        "note": "Modern Vajrayana lay guides (Lama Yeshe / Trungpa / Mingyur — copyrighted)",
    },
    # Kashmir Shaivism
    "KS-01": {
        "provider": "ia",
        "identifier": "VijnanaBhairavaOrDivineConsciousnessJaidevaSingh",
        "note": "Jaideva Singh Vijnana Bhairava",
    },
    "KS-13": {
        "provider": "ia",
        "identifier": "shivasutrasjaidevasingh",
        "note": "Jaideva Singh Shiva Sutras check",
    },
    "KS-17": {
        "provider": "ia",
        "identifier": "SpandaKarikasJaidevaSingh",
        "note": "Jaideva Singh Spanda Karikas check",
    },
    "KS-28": {
        "provider": "ia",
        "identifier": "pratyabhijnahridayajaidevsingh",
        "note": "Jaideva Singh Pratyabhijnahrdayam",
    },
    "KS-29": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Christopher Wallis 2017 Recognition Sutras (copyrighted; Memory-Only Mode + search_web verification)",
    },
    "KS-56": {
        "provider": "ia",
        "identifier": "abhinavaguptahistoricalandphilosophicalstudybykcpandey",
        "note": "K.C. Pandey Abhinavagupta check",
    },
    # Buddhism (SuttaCentral & Open PDFs / IA)
    "B-02": {
        "provider": "suttacentral_nikaya",
        "nikaya": "dn",
        "note": "Digha Nikaya complete CC0 Bhikkhu Sujato",
    },
    "B-03": {
        "provider": "suttacentral_nikaya",
        "nikaya": "mn",
        "note": "Majjhima Nikaya complete CC0 Bhikkhu Sujato",
    },
    "B-04": {
        "provider": "suttacentral_nikaya",
        "nikaya": "sn",
        "note": "Samyutta Nikaya complete CC0 Bhikkhu Sujato",
    },
    "B-05": {
        "provider": "suttacentral_nikaya",
        "nikaya": "an",
        "note": "Anguttara Nikaya complete CC0 Bhikkhu Sujato",
    },
    "B-06": {
        "provider": "suttacentral_nikaya",
        "nikaya": "snp",
        "note": "Suttanipata complete CC0 Bhikkhu Sujato",
    },
    "B-07": {
        "provider": "ia_multi",
        "identifiers": [
            "buddhistlegends01budd",
            "buddhistlegends02budd",
            "buddhistlegends03burluoft",
        ],
        "target_chapters": 72,
        "note": "E.W. Burlingame 1921 Buddhist Legends (HOS 28-30, complete 3-vol Dhammapada Commentary with all 299+ stories)",
    },
    "B-08": {
        "provider": "suttacentral_nikaya",
        "nikaya": "ud",
        "note": "Udana complete CC0 Bhikkhu Sujato",
    },
    "B-09": {
        "provider": "suttacentral_nikaya",
        "nikaya": "thag",
        "note": "Theragatha complete CC0 Bhikkhu Sujato",
    },
    "B-10": {
        "provider": "suttacentral_nikaya",
        "nikaya": "thig",
        "note": "Therigatha complete CC0 Bhikkhu Sujato",
    },
    "B-12": {
        "provider": "suttacentral_uid",
        "uids": ["mn10", "dn22"],
        "note": "Satipatthana Sutta CC0",
    },
    "B-13": {
        "provider": "suttacentral_uid",
        "uids": ["mn118"],
        "note": "Anapanasati Sutta CC0",
    },
    "B-14": {
        "provider": "suttacentral_uid",
        "uids": ["mn119"],
        "note": "Kayagatasati Sutta CC0",
    },
    "B-15": {
        "provider": "suttacentral_uid",
        "uids": ["sn56.11"],
        "note": "Dhammacakkappavattana Sutta CC0",
    },
    "B-16": {
        "provider": "suttacentral_uid",
        "uids": ["sn22.59"],
        "note": "Anattalakkhana Sutta CC0",
    },
    "B-17": {
        "provider": "suttacentral_uid",
        "uids": ["sn35.28"],
        "note": "Adittapariyaya Sutta CC0",
    },
    "B-18": {
        "provider": "suttacentral_uid",
        "uids": ["sn12.15"],
        "note": "Kaccanagotta Sutta CC0",
    },
    "B-19": {
        "provider": "suttacentral_uid",
        "uids": ["sn36.6"],
        "note": "Sallatha Sutta CC0",
    },
    "B-20": {
        "provider": "suttacentral_uid",
        "uids": ["mn63"],
        "note": "Culamalukya Sutta CC0",
    },
    "B-21": {
        "provider": "suttacentral_uid",
        "uids": ["mn22"],
        "note": "Alagaddupama Sutta CC0",
    },
    "B-22": {
        "provider": "suttacentral_uid",
        "uids": ["mn2"],
        "note": "Sabbasava Sutta CC0",
    },
    "B-23": {
        "provider": "suttacentral_uid",
        "uids": ["dn31"],
        "note": "Sigalovada Sutta CC0",
    },
    "B-24": {
        "provider": "suttacentral_uid",
        "uids": ["an3.65"],
        "note": "Kalama Sutta CC0",
    },
    "B-25": {
        "provider": "suttacentral_uid",
        "uids": ["an8.54", "mn143"],
        "note": "Dighajanu & Anathapindikovada Suttas CC0",
    },
    "B-26": {
        "provider": "suttacentral_uid",
        "uids": ["kp5", "kp9"],
        "note": "Mangala & Karaniyametta Suttas CC0",
    },
    "B-27": {
        "provider": "ia",
        "identifier": "Visuddhimagga-ThePathOfPurification",
        "note": "Nanamoli Visuddhimagga check",
    },
    "B-64": {
        "provider": "memory_only",
        "est_real_chars": 325000,
        "target_chapters": 15,
        "verify_with_search_web": True,
        "note": "Shantideva Bodhicaryavatara (thuvienhoasen PDF returned 403 to CLI; use memory_only + search_web verification)",
    },
    # Stoicism (copyrighted modern editions -> memory_only + search_web; public-domain Loeb/Stewart -> IA)
    "S-01": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Robin Hard Oxford 500p+ copyrighted; Memory-Only Mode + search_web verification",
    },
    "S-02": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Robin Waterfield complete works copyrighted; Memory-Only Mode + search_web verification",
    },
    "S-03": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Robert Dobbin Penguin copyrighted; Memory-Only Mode + search_web verification",
    },
    "S-04": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Robin Waterfield Annotated copyrighted; Memory-Only Mode + search_web verification",
    },
    "S-05": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Gregory Hays Modern Library copyrighted; Memory-Only Mode + search_web verification",
    },
    "S-08": {
        "provider": "memory_only",
        "verify_with_search_web": True,
        "note": "Graver & Long Letters on Ethics Univ. Chicago copyrighted; Memory-Only Mode + search_web verification",
    },
    "S-09": {
        "provider": "ia",
        "identifier": "adluciliumepistu01seneuoft",
        "note": "Seneca Epistles Gummere Loeb PD",
    },
    "S-10": {
        "provider": "ia",
        "identifier": "minordialoguesto00seneuoft",
        "note": "Aubrey Stewart 1889 Minor Dialogues PD",
    },
    "S-19": {
        "provider": "ia",
        "identifier": "livesofeminentph02diog",
        "note": "Diogenes Laertius Loeb Vol 2 (Book VII)",
    },
    "S-23": {
        "provider": "ia",
        "identifier": "deofficiiswithan00ciceuoft",
        "note": "Cicero De Officiis Walter Miller Loeb PD",
    },
    "S-24": {
        "provider": "ia",
        "identifier": "definibusbonorum00ciceuoft",
        "note": "Cicero De Finibus H. Rackham Loeb PD",
    },
    "S-25": {
        "provider": "ia",
        "identifier": "tusculandisputat00ciceuoft",
        "note": "Cicero Tusculan Disputations J.E. King Loeb PD",
    },
    "S-26": {
        "provider": "ia",
        "identifier": "denaturadeorumac00ciceuoft",
        "note": "Cicero De Natura Deorum Rackham Loeb PD",
    },
    "S-27": {
        "provider": "ia",
        "identifier": "deoratore02ciceuoft",
        "note": "Cicero De Fato Rackham Loeb check",
    },
    "S-49": {
        "provider": "ia",
        "identifier": "romanstoicismbei00arnouoft",
        "note": "E.V. Arnold Roman Stoicism 1911 PD",
    },
}


def http_json(url: str, timeout: int = 8) -> dict | list | None:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", errors="replace"))
    except (urllib.error.URLError, json.JSONDecodeError, OSError, ValueError):
        return None


def check_ia_item(identifier: str) -> dict | None:
    data = http_json(f"https://archive.org/metadata/{urllib.parse.quote(identifier)}")
    if not isinstance(data, dict):
        return None
    meta = data.get("metadata", {})
    if str(meta.get("access-restricted-item", "")).lower() == "true":
        return None
    colls = meta.get("collection", [])
    if isinstance(colls, str):
        colls = [colls]
    if any(c in ("inlibrary", "printdisabled") for c in colls):
        return None
    lang = str(meta.get("language", "")).lower()
    title_l = str(meta.get("title", "")).lower()
    if (
        lang
        and any(bad in lang for bad in ("fre", "fra", "ger", "deu", "ita", "spa"))
        and "eng" not in lang
    ):
        return None
    if any(
        x in title_l
        for x in ("ou de ", "michel hulin", "traduit", "german", "français", "deutsch")
    ):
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
    fmt = "txt" if chosen["name"].endswith(".txt") else "pdf"
    dl_url = f"https://archive.org/download/{identifier}/{urllib.parse.quote(chosen['name'])}"
    return {
        "sourceMode": "web_source",
        "provider": "internet_archive",
        "identifier": identifier,
        "title": meta.get("title", ""),
        "year": meta.get("date", ""),
        "format": fmt,
        "size_bytes": int(chosen.get("size", 0) or 0),
        "download_url": dl_url,
    }


def search_ia(title: str, author: str) -> dict | None:
    # Require title + last name match AND reject recent copyrighted uploads (post-1960 unless known PD/author-free)
    clean_t = re.sub(r"\([^)]*\)|[*_`]", "", title).split("/")[0].split(":")[0].strip()
    author_tokens = [
        w
        for w in re.findall(r"[A-Za-z]{4,}", author)
        if w.lower()
        not in {"trans", "edited", "with", "press", "oxford", "penguin", "university"}
    ]
    last_tok = author_tokens[-1] if author_tokens else ""
    q = f'title:("{clean_t}") AND mediatype:(texts) AND language:(eng OR English) NOT collection:(inlibrary)'
    url = (
        "https://archive.org/advancedsearch.php?q="
        + urllib.parse.quote(q)
        + "&fl[]=identifier,title,creator,year&rows=8&output=json"
    )
    res = http_json(url)
    docs = (res or {}).get("response", {}).get("docs", [])
    for doc in docs:
        ident = doc.get("identifier")
        if not ident:
            continue
        blob = f"{doc.get('title', '')} {doc.get('creator', '')}".lower()
        if "spiritualquest" in blob:
            continue
        if last_tok and last_tok.lower() not in blob:
            continue
        yr_m = re.search(r"\d{4}", str(doc.get("year", "")))
        if yr_m and int(yr_m.group(0)) > 1929:
            continue
        checked = check_ia_item(ident)
        if checked:
            return checked
    return None


def search_gutenberg(query: str) -> dict | None:
    url = f"https://gutendex.com/books?search={urllib.parse.quote(query)}"
    res = http_json(url)
    for b in (res or {}).get("results", [])[:3]:
        fmts = b.get("formats", {})
        txt_url = (
            fmts.get("text/plain; charset=utf-8")
            or fmts.get("text/plain; charset=us-ascii")
            or fmts.get("text/plain")
        )
        if txt_url:
            return {
                "sourceMode": "web_source",
                "provider": "project_gutenberg",
                "identifier": str(b["id"]),
                "title": b.get("title", ""),
                "format": "txt",
                "download_url": txt_url,
            }
    return None


def resolve_book(book: dict) -> tuple[str, dict]:
    bid = book["id"]
    cur = CURATED_SOURCES.get(bid)
    if cur:
        prov = cur["provider"]
        if prov == "memory_only":
            return bid, {
                "sourceMode": "memory_only",
                "provider": "copyrighted_modern_work",
                **{k: v for k, v in cur.items() if k != "provider"},
            }
        if prov == "ia":
            found = check_ia_item(cur["identifier"])
            if found:
                found["note"] = cur["note"]
                return bid, found
        elif prov == "ia_multi":
            parts = [check_ia_item(ident) for ident in cur.get("identifiers", [])]
            parts = [p for p in parts if p]
            if parts:
                return bid, {
                    "sourceMode": "web_source",
                    "provider": "internet_archive_multi",
                    "identifiers": cur["identifiers"],
                    "download_urls": [p["download_url"] for p in parts],
                    "target_chapters": cur.get("target_chapters", 60),
                    "format": "txt",
                    "note": cur["note"],
                }
        elif prov == "gutenberg":
            found = search_gutenberg(cur["query"])
            if found:
                found["note"] = cur["note"]
                return bid, found
        elif prov in ("suttacentral_nikaya", "suttacentral_uid"):
            return bid, {
                **cur,
                "sourceMode": "web_source",
                "sc_kind": prov,
                "provider": "suttacentral",
                "format": "sc_json",
            }
        elif prov == "url_pdf":
            return bid, {
                "sourceMode": "web_source",
                "provider": "direct_open_pdf",
                "format": "pdf",
                "download_url": cur["url"],
                "note": cur["note"],
            }
        elif prov == "hybrid_refs":
            return bid, {
                "sourceMode": "hybrid_grounded",
                "provider": "hybrid_public_refs",
                **{k: v for k, v in cur.items() if k != "provider"},
            }

    # Automatic discovery fallback: IA with strict title + author + pre-1965 PD filter
    ia_res = search_ia(book["title"], book["author_or_translator"])
    if ia_res:
        return bid, ia_res

    return bid, {
        "sourceMode": "memory_only",
        "provider": "none_free_legal_verified",
        "note": "No unrestricted free legal full text found; synthesize faithfully from memory/search with verified page calibration.",
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--tier", type=int, default=0, help="Only discover for tier N (1,2,3); 0=all"
    )
    parser.add_argument(
        "--limit", type=int, default=0, help="Max pending books to query"
    )
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    catalog = {}
    if CATALOG_PATH.exists() and not args.refresh:
        catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8")).get("books", {})

    todo = []
    for b in manifest["books"]:
        if args.tier and b["tier"] != args.tier:
            continue
        if b["id"] in catalog and not args.refresh:
            continue
        todo.append(b)
    if args.limit:
        todo = todo[: args.limit]

    print(
        f"Discovering open sources for {len(todo)} books (already cataloged: {len(catalog)})..."
    )
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for i, (bid, info) in enumerate(pool.map(resolve_book, todo), start=1):
            catalog[bid] = info
            if i % 15 == 0 or i == len(todo):
                print(
                    f"  processed {i}/{len(todo)} -> latest {bid}: {info['sourceMode']} ({info['provider']})"
                )
                CATALOG_PATH.write_text(
                    json.dumps(
                        {
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                            "books": catalog,
                        },
                        indent=2,
                        ensure_ascii=False,
                    ),
                    encoding="utf-8",
                )

    CATALOG_PATH.write_text(
        json.dumps(
            {"updated_at": datetime.now(timezone.utc).isoformat(), "books": catalog},
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    modes = {}
    for v in catalog.values():
        m = v["sourceMode"]
        modes[m] = modes.get(m, 0) + 1
    print("Discovery summary:", modes)


if __name__ == "__main__":
    main()
