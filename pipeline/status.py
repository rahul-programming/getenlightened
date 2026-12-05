#!/usr/bin/env python3
"""Print live progress across the 324-book synthesis pipeline and list next priority batch."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "pipeline" / "manifest.json"
STATE_PATH = ROOT / "pipeline" / "state.json"


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))["books"]

    total = len(manifest["books"])
    counts = {"verified": 0, "in_progress": 0, "pending": 0}
    by_stream: dict[str, dict[str, int]] = {}
    total_chars = 0
    total_target = 0

    for b in manifest["books"]:
        st = state[b["id"]]
        counts[st["status"]] = counts.get(st["status"], 0) + 1
        s = b["stream_name"]
        by_stream.setdefault(s, {"verified": 0, "in_progress": 0, "pending": 0, "total": 0})
        by_stream[s][st["status"]] += 1
        by_stream[s]["total"] += 1
        total_chars += st.get("actual_chars", 0)
        total_target += b["min_target_chars"]

    print(f"=== 324-Book Synthesis Pipeline Status ===")
    print(f"Verified: {counts['verified']}/{total} | In Progress: {counts['in_progress']} | Pending: {counts['pending']}")
    print(f"Volume:   {total_chars:,} / {total_target:,} target chars ({(total_chars / max(total_target,1))*100:.2f}%)\n")

    print("By Stream:")
    for s, d in by_stream.items():
        print(f"  - {s:18s}: {d['verified']:2d}/{d['total']:2d} verified | {d['in_progress']:2d} in-progress | {d['pending']:2d} pending")

    print("\nNext Priority Queue (top 10 unfinished):")
    shown = 0
    for b in manifest["books"]:
        st = state[b["id"]]
        if st["status"] != "verified":
            done_ch = len(st.get("chapters_done", []))
            print(f"  #{b['priority_rank']:03d} [{b['id']:5s}] Tier {b['tier']} ({b['stream_name']}) — {b['title']} | {st['status']} ({done_ch}/{b['target_chapters']} ch, {st.get('actual_chars',0):,}/{b['min_target_chars']:,} chars)")
            shown += 1
            if shown >= 10:
                break


if __name__ == "__main__":
    main()
