#!/usr/bin/env python3
"""Build responsive static HTML pages from protocols, strategy diagrams, manifest, and assembled books."""

from __future__ import annotations

import html
import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "pipeline" / "manifest.json"
STATE_PATH = ROOT / "pipeline" / "state.json"
PROTOCOLS_PATH = ROOT / "content" / "protocols" / "protocols.json"
ASSEMBLED_DIR = ROOT / "content" / "books-assembled"
DIAGRAMS_SRC = ROOT / "docs" / "diagrams"
SITE_DIR = ROOT / "site"

STREAM_COLORS = {
    "yoga": ("Yoga", "#B85D19", "#E08B4D"),
    "tantra": ("Tantra", "#9E2A4B", "#D6687E"),
    "kashmir-shaivism": ("Kashmir Shaivism", "#533E85", "#9B86D4"),
    "buddhism": ("Buddhism", "#236455", "#52A890"),
    "stoicism": ("Stoicism", "#2E5274", "#6B95BD"),
}

STYLES_CSS = """
:root {
  --bg: #FAF7F2;
  --surface: #FFFFFF;
  --surface-alt: #F3EDE2;
  --ink: #1C1917;
  --muted: #57534E;
  --border: #DDD5C7;
  --accent: #533E85;
  --accent-ink: #FFFFFF;
  --yoga: #B85D19;
  --tantra: #9E2A4B;
  --ks: #533E85;
  --buddhism: #236455;
  --stoicism: #2E5274;
  --warn: #B45309;
  --danger: #B91C1C;
  --ok: #15803D;
}
html[data-theme="dark"] {
  --bg: #111317;
  --surface: #181B20;
  --surface-alt: #20242B;
  --ink: #F2EFE9;
  --muted: #A6A095;
  --border: #2C313A;
  --accent: #9B86D4;
  --accent-ink: #111317;
  --yoga: #E08B4D;
  --tantra: #DF6B88;
  --ks: #A593E0;
  --buddhism: #58B096;
  --stoicism: #719BC4;
  --warn: #F59E0B;
  --danger: #F87171;
  --ok: #4ADE80;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--bg); color: var(--ink); font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.65; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
h1, h2, h3, .serif { font-family: Georgia, "Times New Roman", serif; letter-spacing: -0.01em; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }

.app-shell { display: flex; min-height: 100vh; }
.sidebar {
  width: 256px; flex-shrink: 0; background: var(--surface); border-right: 1px solid var(--border);
  padding: 20px 16px; position: sticky; top: 0; height: 100vh; overflow-y: auto; display: flex; flex-direction: column; gap: 18px;
}
.brand-title { font-size: 1.15rem; font-weight: 700; margin: 0; }
.brand-sub { font-size: 0.78rem; color: var(--muted); margin-top: 2px; }
.nav-group-label { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 8px 8px 4px; }
.nav-link {
  display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; border-radius: 8px;
  color: var(--ink); font-size: 0.88rem; font-weight: 500; transition: background 0.15s;
}
.nav-link:hover { background: var(--surface-alt); text-decoration: none; }
.nav-link.active { background: var(--surface-alt); border-left: 3px solid var(--accent); font-weight: 600; }

.mobile-header {
  display: none; position: sticky; top: 0; z-index: 40; background: var(--surface); border-bottom: 1px solid var(--border);
  padding: 12px 16px; align-items: center; justify-content: space-between;
}
.mobile-bottom {
  display: none; position: fixed; bottom: 0; left: 0; right: 0; z-index: 40;
  background: var(--surface); border-top: 1px solid var(--border); padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
  justify-content: space-around;
}
.mobile-bottom a { font-size: 0.72rem; padding: 6px 8px; color: var(--muted); font-weight: 600; text-align: center; }
.mobile-bottom a.active { color: var(--accent); }

.main { flex: 1; min-width: 0; max-width: 1120px; margin: 0 auto; padding: 28px 28px 88px; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 20px; margin-bottom: 18px; }
.card-alt { background: var(--surface-alt); border: 1px solid var(--border); border-radius: 12px; padding: 16px; }
.grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
.grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 14px; }
.grid-5 { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }

.badge { display: inline-block; font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface-alt); }
.badge-yoga { color: var(--yoga); border-color: var(--yoga); }
.badge-tantra { color: var(--tantra); border-color: var(--tantra); }
.badge-kashmir-shaivism { color: var(--ks); border-color: var(--ks); }
.badge-buddhism { color: var(--buddhism); border-color: var(--buddhism); }
.badge-stoicism { color: var(--stoicism); border-color: var(--stoicism); }
.badge-ok { color: var(--ok); border-color: var(--ok); }
.badge-warn { color: var(--warn); border-color: var(--warn); }

.btn {
  display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 8px;
  border: 1px solid var(--border); background: var(--surface-alt); color: var(--ink);
  font-size: 0.82rem; font-weight: 600; cursor: pointer;
}
.btn-primary { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.progress-track { width: 100%; height: 10px; border-radius: 999px; background: var(--surface-alt); overflow: hidden; border: 1px solid var(--border); }
.progress-fill { height: 100%; background: var(--accent); border-radius: 999px; transition: width 0.3s; }

.toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 16px; }
.input { padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); color: var(--ink); font-size: 0.88rem; min-width: 210px; flex: 1; }
.pill-row { display: flex; flex-wrap: wrap; gap: 6px; }
.pill { padding: 5px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 600; border: 1px solid var(--border); background: var(--surface); color: var(--muted); cursor: pointer; }
.pill.active { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }

.diagram-wrap { width: 100%; overflow-x: auto; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); padding: 14px; margin-top: 12px; }
.chapter-block { border-top: 3px solid var(--accent); }
.callout-precaution { border-left: 4px solid var(--danger); background: var(--surface-alt); padding: 12px 14px; border-radius: 0 8px 8px 0; margin-top: 10px; }
.callout-why { border-left: 4px solid var(--buddhism); background: var(--surface-alt); padding: 12px 14px; border-radius: 0 8px 8px 0; margin-top: 10px; }
.callout-steps { border-left: 4px solid var(--yoga); background: var(--surface-alt); padding: 12px 14px; border-radius: 0 8px 8px 0; margin-top: 10px; }

table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
th { color: var(--muted); font-size: 0.76rem; text-transform: uppercase; letter-spacing: 0.04em; }
.table-wrap { width: 100%; overflow-x: auto; }

.mindmap-tree ul { list-style: none; padding-left: 18px; border-left: 1px dashed var(--border); margin: 6px 0; }
.mindmap-tree li { margin: 8px 0; }
.mindmap-node { padding: 8px 10px; border-radius: 8px; background: var(--surface-alt); border: 1px solid var(--border); }

@media (max-width: 860px) {
  .sidebar { display: none; }
  .mobile-header { display: flex; }
  .mobile-bottom { display: flex; }
  .main { padding: 18px 14px 86px; }
}
""".strip()

APP_JS = """
(function() {
  const saved = localStorage.getItem('ge_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);

  window.toggleTheme = function() {
    const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', cur);
    localStorage.setItem('ge_theme', cur);
    document.querySelectorAll('[data-theme-label]').forEach(el => {
      el.textContent = cur === 'dark' ? 'Light Mode' : 'Dark Mode';
    });
  };

  document.addEventListener('DOMContentLoaded', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    document.querySelectorAll('[data-theme-label]').forEach(el => {
      el.textContent = cur === 'dark' ? 'Light Mode' : 'Dark Mode';
    });

    // Render declarative chapter/protocol diagrams
    document.querySelectorAll('[data-diagram-json]').forEach(host => {
      try {
        const d = JSON.parse(host.getAttribute('data-diagram-json'));
        host.innerHTML = renderDiagramHTML(d);
      } catch (e) {
        host.textContent = 'Diagram render error: ' + e.message;
      }
    });

    // Stream table/card filter
    const searchInput = document.getElementById('canon-search');
    if (searchInput) {
      let tierFilter = 'all';
      let statusFilter = 'all';
      const applyFilter = () => {
        const q = searchInput.value.trim().toLowerCase();
        document.querySelectorAll('[data-book-row]').forEach(row => {
          const text = row.getAttribute('data-search-text').toLowerCase();
          const tier = row.getAttribute('data-tier');
          const status = row.getAttribute('data-status');
          const okQ = !q || text.includes(q);
          const okT = tierFilter === 'all' || tier === tierFilter;
          const okS = statusFilter === 'all' || status === statusFilter;
          row.style.display = (okQ && okT && okS) ? '' : 'none';
        });
      };
      searchInput.addEventListener('input', applyFilter);
      document.querySelectorAll('[data-filter-tier]').forEach(btn => {
        btn.addEventListener('click', () => {
          tierFilter = btn.getAttribute('data-filter-tier');
          document.querySelectorAll('[data-filter-tier]').forEach(b => b.classList.toggle('active', b === btn));
          applyFilter();
        });
      });
      document.querySelectorAll('[data-filter-status]').forEach(btn => {
        btn.addEventListener('click', () => {
          statusFilter = btn.getAttribute('data-filter-status');
          document.querySelectorAll('[data-filter-status]').forEach(b => b.classList.toggle('active', b === btn));
          applyFilter();
        });
      });
    }

    // Idea cards filter
    document.querySelectorAll('[data-card-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        const kind = btn.getAttribute('data-card-filter');
        document.querySelectorAll('[data-card-filter]').forEach(b => b.classList.toggle('active', b === btn));
        document.querySelectorAll('[data-idea-card]').forEach(c => {
          c.style.display = (kind === 'all' || c.getAttribute('data-idea-card') === kind) ? '' : 'none';
        });
      });
    });
  });

  function esc(s) {
    return String(s || '').replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  }

  function colorVar(c) {
    const map = { amber:'var(--yoga)', blue:'var(--stoicism)', emerald:'var(--buddhism)', purple:'var(--ks)', rose:'var(--tantra)' };
    return map[c] || 'var(--accent)';
  }

  function renderDiagramHTML(d) {
    const cap = d.caption ? `<div style="font-size:0.78rem;color:var(--muted);margin-bottom:10px">${esc(d.caption)}</div>` : '';
    const hdr = `<div style="font-weight:700;font-size:0.95rem;margin-bottom:2px">${esc(d.title)}</div>${cap}`;

    if (d.type === 'comparison' && d.comparison) {
      const a = d.comparison.sideA, b = d.comparison.sideB;
      const side = (s, col) => `
        <div style="flex:1;min-width:240px;background:var(--surface);border:1px solid ${col};border-top:4px solid ${col};border-radius:10px;padding:12px">
          <div style="font-size:0.72rem;font-weight:700;color:${col}">${esc(s.badge || '')}</div>
          <div style="font-weight:700;font-size:0.95rem;margin:2px 0">${esc(s.title)}</div>
          <div style="font-size:0.78rem;color:var(--muted);margin-bottom:8px">${esc(s.subtitle || '')}</div>
          <ul style="margin:0;padding-left:18px;font-size:0.84rem">${(s.items||[]).map(i=>`<li style="margin:4px 0">${esc(i)}</li>`).join('')}</ul>
        </div>`;
      return hdr + `<div style="display:flex;flex-wrap:wrap;gap:12px">${side(a, 'var(--warn)')}${side(b, 'var(--ok)')}</div>`;
    }

    if (d.type === 'matrix' && d.quadrants) {
      return hdr + `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">` +
        d.quadrants.map(q => {
          const col = colorVar(q.color);
          return `<div style="background:var(--surface);border:1px solid ${col};border-top:4px solid ${col};border-radius:10px;padding:12px">
            <div style="font-weight:700;font-size:0.88rem;color:${col};margin-bottom:4px">${esc(q.title)}</div>
            <div style="font-size:0.82rem;color:var(--muted)">${esc(q.description)}</div>
          </div>`;
        }).join('') + `</div>`;
    }

    // SVG flow, cycle, timeline
    const nodes = d.nodes || [];
    const w = Math.max(660, nodes.length * 185);
    const cardW = 165, gap = 22, startX = 16;
    const isCycle = d.type === 'cycle';
    const h = isCycle ? 185 : 155;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="width:100%;min-width:${Math.min(w,720)}px;height:auto;display:block">
      <defs><marker id="dgarr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--muted)"/></marker></defs>`;
    nodes.forEach((n, idx) => {
      const x = startX + idx * (cardW + gap);
      const y = 18;
      const col = colorVar(n.color);
      svg += `<rect x="${x}" y="${y}" width="${cardW}" height="106" rx="10" fill="var(--surface)" stroke="${col}" stroke-width="1.6"/>
        <rect x="${x}" y="${y}" width="${cardW}" height="4" rx="2" fill="${col}"/>
        <foreignObject x="${x+8}" y="${y+10}" width="${cardW-16}" height="90">
          <div xmlns="http://www.w3.org/1999/xhtml" style="font-family:sans-serif;font-size:12px;line-height:1.3;color:var(--ink)">
            <div style="font-weight:700;margin-bottom:4px">${esc(n.label)}</div>
            <div style="font-size:11.5px;color:var(--muted)">${esc(n.sublabel || '')}</div>
          </div>
        </foreignObject>`;
      if (idx < nodes.length - 1) {
        const x1 = x + cardW, x2 = x + cardW + gap - 2, ym = y + 53;
        svg += `<line x1="${x1}" y1="${ym}" x2="${x2}" y2="${ym}" stroke="var(--muted)" stroke-width="1.6" marker-end="url(#dgarr)"/>`;
      }
    });
    if (isCycle && nodes.length >= 2) {
      const xLast = startX + (nodes.length - 1) * (cardW + gap) + cardW / 2;
      const xFirst = startX + cardW / 2;
      svg += `<path d="M ${xLast} 124 C ${xLast} 172, ${xFirst} 172, ${xFirst} 126" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4" marker-end="url(#dgarr)"/>`;
    }
    svg += `</svg>`;
    return hdr + svg;
  }
})();
""".strip()


def esc(s: str) -> str:
    return html.escape(str(s or ""))


def render_shell(title: str, rel_root: str, active_nav: str, body_html: str) -> str:
    def nav_cls(key: str) -> str:
        return "nav-link active" if active_nav == key else "nav-link"

    def mnav_cls(key: str) -> str:
        return "active" if active_nav == key else ""

    return f"""<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{esc(title)} · Lay Liberation Studio</title>
  <link rel="stylesheet" href="{rel_root}assets/styles.css" />
  <script defer src="{rel_root}assets/app.js"></script>
</head>
<body>
  <header class="mobile-header">
    <div>
      <strong class="serif">Liberation Studio</strong>
      <div class="brand-sub">2h Weekday · 6h Weekend</div>
    </div>
    <button class="btn" onclick="toggleTheme()"><span data-theme-label>Dark Mode</span></button>
  </header>

  <div class="app-shell">
    <aside class="sidebar">
      <div>
        <h2 class="brand-title serif">Liberation Studio</h2>
        <div class="brand-sub">Neutral First-Person Awareness · 350 Texts</div>
      </div>

      <div>
        <div class="nav-group-label">Core Architecture</div>
        <a class="{nav_cls("home")}" href="{rel_root}index.html"><span>Overview &amp; Progress</span></a>
        <a class="{nav_cls("strategy")}" href="{rel_root}strategy.html"><span>5-Stream Strategy &amp; SVGs</span></a>
        <a class="{nav_cls("protocols")}" href="{rel_root}protocols/index.html"><span>Practical Protocols</span></a>
      </div>

      <div>
        <div class="nav-group-label">Five Traditions</div>
        <a class="{nav_cls("yoga")}" href="{rel_root}streams/yoga.html"><span>Yoga</span><span class="mono">68</span></a>
        <a class="{nav_cls("tantra")}" href="{rel_root}streams/tantra.html"><span>Tantra</span><span class="mono">64</span></a>
        <a class="{nav_cls("kashmir-shaivism")}" href="{rel_root}streams/kashmir-shaivism.html"><span>Kashmir Shaivism</span><span class="mono">60</span></a>
        <a class="{nav_cls("buddhism")}" href="{rel_root}streams/buddhism.html"><span>Buddhism</span><span class="mono">98</span></a>
        <a class="{nav_cls("stoicism")}" href="{rel_root}streams/stoicism.html"><span>Stoicism</span><span class="mono">60</span></a>
      </div>

      <div style="margin-top:auto">
        <button class="btn" style="width:100%;justify-content:center" onclick="toggleTheme()">
          <span data-theme-label>Dark Mode</span>
        </button>
      </div>
    </aside>

    <main class="main">
      {body_html}
    </main>
  </div>

  <nav class="mobile-bottom">
    <a class="{mnav_cls("home")}" href="{rel_root}index.html">Home</a>
    <a class="{mnav_cls("protocols")}" href="{rel_root}protocols/index.html">Protocols</a>
    <a class="{mnav_cls("strategy")}" href="{rel_root}strategy.html">Strategy</a>
    <a class="{mnav_cls("yoga")}" href="{rel_root}streams/yoga.html">Canon</a>
  </nav>
</body>
</html>
"""


def build_protocols(protocols_data: dict) -> None:
    proto_dir = SITE_DIR / "protocols"
    proto_dir.mkdir(parents=True, exist_ok=True)
    protos = protocols_data["protocols"]

    cards = []
    for p in protos:
        refs = " ".join(
            f'<span class="badge mono">{esc(r)}</span>' for r in p["canonRefs"][:6]
        )
        cards.append(f"""
        <div class="card">
          <div class="badge" style="margin-bottom:8px">{esc(p["badge"])}</div>
          <h3 style="margin:0 0 6px"><a href="{esc(p["slug"])}.html">{esc(p["title"])}</a></h3>
          <p style="font-size:0.9rem;color:var(--muted);margin:0 0 12px">{esc(p["summary"])}</p>
          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:12px">{refs}</div>
          <a class="btn btn-primary" href="{esc(p["slug"])}.html">Open Full Protocol →</a>
        </div>
        """)

    index_body = f"""
    <div class="card">
      <div class="badge">2h WEEKDAY · 6h WEEKEND · NEUTRAL FIRST-PERSON AWARENESS</div>
      <h1 style="margin:8px 0 6px">Practical Liberation Protocols</h1>
      <p style="color:var(--muted);margin:0">Exact daily &amp; weekend procedures, autonomic &amp; cognitive neuroscience mechanisms, clinical contraindications, and scriptural anchors across all 350 books.</p>
    </div>
    <div class="grid-2">{"".join(cards)}</div>
    """
    (proto_dir / "index.html").write_text(
        render_shell("Practical Protocols", "../", "protocols", index_body),
        encoding="utf-8",
    )

    for p in protos:
        steps_html = []
        for st in p["steps"]:
            lis = "".join(f"<li>{esc(a)}</li>" for a in st["actions"])
            steps_html.append(f"""
            <div class="callout-steps">
              <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
                <strong>{esc(st["phase"])}</strong>
                <span class="mono" style="font-size:0.78rem;color:var(--muted)">{esc(st["timing"])}</span>
              </div>
              <ul style="margin:6px 0 0;padding-left:20px">{lis}</ul>
            </div>
            """)

        why_html = "".join(f"<li>{esc(w)}</li>" for w in p["whyItWorks"])
        prec_html = "".join(f"<li>{esc(pr)}</li>" for pr in p["precautions"])
        refs_html = " ".join(
            f'<span class="badge mono">{esc(r)}</span>' for r in p["canonRefs"]
        )
        diag_attr = html.escape(json.dumps(p["diagram"], ensure_ascii=False))

        page_body = f"""
        <div style="margin-bottom:12px"><a href="index.html">← All Practical Protocols</a></div>
        <div class="card">
          <div class="badge">{esc(p["badge"])}</div>
          <h1 style="margin:8px 0 6px">{esc(p["title"])}</h1>
          <p style="color:var(--muted)">{esc(p["summary"])}</p>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">{refs_html}</div>
          <div class="diagram-wrap" data-diagram-json="{diag_attr}"></div>
        </div>

        <div class="card">
          <h2 style="margin-top:0">Exact Step-by-Step Procedure</h2>
          {"".join(steps_html)}
        </div>

        <div class="card">
          <h2 style="margin-top:0">Why It Works (Physiology, Neurobiology &amp; Theory)</h2>
          <div class="callout-why"><ul style="margin:0;padding-left:20px">{why_html}</ul></div>
        </div>

        <div class="card">
          <h2 style="margin-top:0">Precautions, Contraindications &amp; Near Enemies</h2>
          <div class="callout-precaution"><ul style="margin:0;padding-left:20px">{prec_html}</ul></div>
        </div>
        """
        (proto_dir / f"{p['slug']}.html").write_text(
            render_shell(p["title"], "../", "protocols", page_body), encoding="utf-8"
        )


def build_strategy_page() -> None:
    diag_dest = SITE_DIR / "diagrams"
    diag_dest.mkdir(parents=True, exist_ok=True)
    svgs = sorted(DIAGRAMS_SRC.glob("*.svg")) if DIAGRAMS_SRC.exists() else []
    blocks = []
    for svg in svgs:
        shutil.copy2(svg, diag_dest / svg.name)
        label = svg.stem.replace("-", " ").title()
        blocks.append(f"""
        <div class="card">
          <h3 style="margin-top:0">{esc(label)}</h3>
          <div class="diagram-wrap">
            <img src="diagrams/{esc(svg.name)}" alt="{esc(label)}" style="max-width:100%;height:auto;display:block" />
          </div>
        </div>
        """)

    body = f"""
    <div class="card">
      <div class="badge">5-LAYER OPERATING SYSTEM · HIERARCHICAL SUB-NODES</div>
      <h1 style="margin:8px 0 6px">Unified 5-Stream Synthesis Strategy</h1>
      <p style="color:var(--muted);margin:0">Modular macro-to-sub-node diagrams illustrating how Yoga, Tantra, Kashmir Shaivism, Buddhism, and Stoicism reconcile theoretically and supplement one another practically.</p>
    </div>
    {"".join(blocks)}
    """
    (SITE_DIR / "strategy.html").write_text(
        render_shell("Synthesis Strategy", "", "strategy", body), encoding="utf-8"
    )


def render_mindmap_html(node: dict) -> str:
    if not node:
        return ""
    title = esc(node.get("label") or node.get("title") or "Concept")
    desc = esc(node.get("description") or "")
    children = node.get("children", [])
    inner = "".join(render_mindmap_html(c) for c in children)
    ul = f"<ul>{inner}</ul>" if inner else ""
    return f"""<li><div class="mindmap-node"><strong>{title}</strong>{f'<div style="font-size:0.84rem;color:var(--muted);margin-top:2px">{desc}</div>' if desc else ""}</div>{ul}</li>"""


def build_book_pages(manifest: dict, state_books: dict) -> int:
    books_dir = SITE_DIR / "books"
    books_dir.mkdir(parents=True, exist_ok=True)
    built = 0

    for b in manifest["books"]:
        bid = b["id"]
        assembled_path = ASSEMBLED_DIR / f"{bid}.json"
        if not assembled_path.exists():
            continue
        data = json.loads(assembled_path.read_text(encoding="utf-8"))
        ops = data.get("onePageSummary", {})
        blinks = data.get("blinks", [])
        cards = data.get("ideaCards", [])
        analogies = data.get("textualAnalogies", [])
        cross_syn = data.get("crossStreamSynthesis", {})
        mindmap = data.get("mindMap", {})

        pillars_html = "".join(
            f"""<div class="card-alt"><strong>{esc(p.get("title"))}</strong><p style="margin:6px 0 0;font-size:0.88rem">{esc(p.get("description"))}</p></div>"""
            for p in ops.get("keyPillars", [])
        )
        steps_html = "".join(
            f"""<li><strong>Stage {esc(s.get("step"))}: {esc(s.get("name"))}</strong> — {esc(s.get("summary"))}</li>"""
            for s in ops.get("frameworkSteps", [])
        )
        strengths_html = "".join(f"<li>{esc(x)}</li>" for x in ops.get("strengths", []))
        debates_html = "".join(
            f"<li>{esc(x)}</li>"
            for x in (
                ops.get("internalTensionsAndDebates")
                or ops.get("blindSpotsAndCounterarguments", [])
            )
        )

        cross_syn_html = "".join(
            f"""<div class="card-alt"><strong style="text-transform:capitalize">{esc(k.replace("kashmirShaivism", "Kashmir Shaivism"))}</strong><p style="margin:4px 0 0;font-size:0.86rem">{esc(v)}</p></div>"""
            for k, v in cross_syn.items()
            if v
        )

        toc_links = "".join(
            f'<li><a href="#ch-{ch.get("order")}">Ch. {esc(ch.get("order"))}: {esc(ch.get("headline"))}</a></li>'
            for ch in blinks
        )

        chapters_html = []
        audit_rows = []
        for ch in blinks:
            paras = "".join(
                f"<p>{esc(para)}</p>"
                for para in str(ch.get("content", "")).split("\n\n")
                if para.strip()
            )
            terms_html = "".join(
                f"""<div class="card-alt"><strong class="mono" style="font-size:0.84rem">{esc(t.get("term"))}</strong><div style="font-size:0.84rem;color:var(--muted);margin-top:2px">{esc(t.get("meaning"))}</div></div>"""
                for t in ch.get("keyTerms", [])
            )
            parallels_html = "".join(
                f"""<div class="callout-why" style="margin-top:8px"><strong>{esc(pr.get("stream"))} · {esc(pr.get("concept"))}:</strong> {esc(pr.get("relation"))}</div>"""
                for pr in ch.get("crossStreamParallels", [])
            )
            diag_attr = html.escape(
                json.dumps(ch.get("diagram", {}), ensure_ascii=False)
            )
            scope = ch.get("sectionScope") or ch.get("scope") or ""
            orig_ch = ch.get("origChars") or round(
                data.get("estimatedOrigChars", 0) / max(len(blinks), 1)
            )
            gen_ch = ch.get("generatedContentChars") or len(
                str(ch.get("content", "")).strip()
            )
            min_ch = ch.get("minTargetChars") or round(orig_ch * 0.30)
            pct_ch = ch.get("pctOfOriginal") or round(
                (gen_ch / max(orig_ch, 1)) * 100, 1
            )
            basis_lbl = (
                "Web PD Text"
                if ch.get("origBasis") == "measured_web_source"
                else "Page Est."
            )
            ok_ch = gen_ch >= min_ch
            audit_rows.append(
                f"""<tr>
                  <td class="mono">Ch.{esc(ch.get("order"))}</td>
                  <td><a href="#ch-{esc(ch.get("order"))}">{esc(ch.get("headline"))}</a>{f'<div style="font-size:0.76rem;color:var(--muted)">{esc(scope)}</div>' if scope else ""}</td>
                  <td class="mono">{orig_ch:,}</td>
                  <td class="mono" style="font-size:0.78rem">{basis_lbl}</td>
                  <td class="mono">{min_ch:,}</td>
                  <td class="mono"><strong>{gen_ch:,}</strong></td>
                  <td class="mono"><strong>{pct_ch}%</strong></td>
                  <td><span class="badge {"badge-ok" if ok_ch else "badge-warn"}">{"PASS" if ok_ch else "LOW"}</span></td>
                </tr>"""
            )
            chapters_html.append(f"""
            <article id="ch-{esc(ch.get("order"))}" class="card chapter-block">
              <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;align-items:center">
                <div class="mono" style="font-size:0.78rem;color:var(--muted)">CHAPTER {esc(ch.get("order"))}{f" · {esc(scope)}" if scope else ""}</div>
                <span class="badge {"badge-ok" if ok_ch else "badge-warn"} mono">Prose {gen_ch:,} / {orig_ch:,} chars ({pct_ch}%)</span>
              </div>
              <h2 style="margin:6px 0 10px">{esc(ch.get("headline"))}</h2>
              {paras}
              {f'<h3>Key Terms &amp; Concepts</h3><div class="grid-2">{terms_html}</div>' if terms_html else ""}
              {f'<h3 style="margin-top:14px">Cross-Stream Parallels &amp; Contrasts</h3>{parallels_html}' if parallels_html else ""}
              <p style="margin-top:12px"><strong>Core Synthesis:</strong> <em>{esc(ch.get("keyTakeaway"))}</em></p>
              <div class="diagram-wrap" data-diagram-json="{diag_attr}"></div>
            </article>
            """)

        cards_html = "".join(
            f"""<div class="card-alt" data-idea-card="{esc(c.get("type", "concept"))}">
              <div class="badge" style="margin-bottom:6px">{esc(c.get("type", "concept")).upper()}</div>
              <h4 style="margin:0 0 6px">{esc(c.get("title"))}</h4>
              <p style="font-size:0.86rem;margin:0">{esc(c.get("content"))}</p>
            </div>"""
            for c in cards
        )

        analogies_html = "".join(
            f"<div class='card-alt'><strong>{esc(an.get('title'))}</strong><p style='margin:4px 0 0;font-size:0.86rem'>{esc(an.get('explanation'))}</p></div>"
            for an in analogies
        )

        exec_paras = "".join(
            f"<p>{esc(p)}</p>"
            for p in str(ops.get("executiveSummary", "")).split("\n\n")
            if p.strip()
        )
        neutral_framing = (
            data.get("neutralAwarenessFraming")
            or data.get("neutralAwarenessBridge")
            or ""
        )
        src_mode = data.get("sourceMode", "memory_only")
        src_badge = (
            "Web Full-Text Grounded"
            if src_mode == "web_source"
            else "Memory-Only + Web Verified"
        )
        content_chars = data.get("contentChars") or sum(
            c.get("generatedContentChars", len(str(c.get("content", "")).strip()))
            for c in blinks
        )
        orig_total = data.get("estimatedOrigChars", 0)
        min_total = data.get("minTargetChars", 0)
        prose_pct = data.get("pctOfOriginal") or round(
            (content_chars / max(orig_total, 1)) * 100, 1
        )
        verified_urls_html = "".join(
            f'<li><a href="{esc(u)}" target="_blank" rel="noopener noreferrer">{esc(u)}</a></li>'
            for u in data.get("verifiedUrls", [])
            if str(u).startswith("http")
        )
        web_verif_note = data.get("webVerificationSummary", "") or data.get(
            "sourceNote", ""
        )
        neutral_card = (
            f'<div class="callout-why"><strong>Neutral First-Person Awareness Framing:</strong> {esc(neutral_framing)}</div>'
            if neutral_framing
            else ""
        )
        verif_urls_block = (
            f'<ul style="margin:6px 0 0;padding-left:18px">{verified_urls_html}</ul>'
            if verified_urls_html
            else ""
        )
        verif_card = (
            f'<div class="card-alt" style="margin-top:10px;font-size:0.84rem"><strong>Source &amp; Verification Audit:</strong> {esc(web_verif_note)}{verif_urls_block}</div>'
            if (web_verif_note or verified_urls_html)
            else ""
        )
        stream_cls = esc(b["stream"])
        stream_lbl = esc(b["stream_name"])
        tier_lbl = esc(b["tier"])
        total_verdict_cls = "badge-ok" if content_chars >= min_total else "badge-warn"
        total_verdict_lbl = "VERIFIED" if content_chars >= min_total else "SHORT"
        audit_tbody = "".join(audit_rows)
        body = f"""
        <div style="margin-bottom:12px">
          <a href="../streams/{stream_cls}.html">← Back to {stream_lbl} Canon</a>
        </div>
        <div class="card">
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <span class="badge badge-{stream_cls}">{stream_lbl}</span>
            <span class="badge mono">{esc(bid)} · Tier {tier_lbl}</span>
            <span class="badge mono">{esc(src_badge)}</span>
            <span class="badge badge-ok mono">{content_chars:,} prose chars / {orig_total:,} orig ({prose_pct}% depth · {data.get("actualChars", 0):,} total)</span>
          </div>
          <h1 style="margin:4px 0 4px">{esc(data.get("title"))}</h1>
          <div style="color:var(--muted);margin-bottom:12px">{esc(data.get("author"))} · {esc(data.get("subtheme"))}</div>
          <p><strong>Synopsis:</strong> {esc(ops.get("elevatorPitch"))}</p>
          <p><strong>Core Thesis:</strong> {esc(ops.get("coreThesis"))}</p>
          {neutral_card}
          {verif_card}
        </div>

        <div class="card">
          <h2 style="margin-top:0">Chapter Navigation ({len(blinks)} Chapters)</h2>
          <ol style="columns:2;column-gap:24px;padding-left:20px;margin:0">{toc_links}</ol>
        </div>

        <div class="card">
          <h2 style="margin-top:0">Per-Chapter Length Verification Audit (≥30% Target)</h2>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Ch</th><th>Section &amp; Scope</th><th>Orig Chars</th><th>Basis</th><th>30% Floor</th><th>Generated Prose</th><th>Ratio</th><th>Status</th></tr>
              </thead>
              <tbody>{audit_tbody}</tbody>
              <tfoot>
                <tr>
                  <th colspan="2">Total Pure Chapter Prose ({len(blinks)} Chapters)</th>
                  <th class="mono">{orig_total:,}</th>
                  <th class="mono">{esc(src_mode)}</th>
                  <th class="mono">{min_total:,}</th>
                  <th class="mono">{content_chars:,}</th>
                  <th class="mono">{prose_pct}%</th>
                  <th><span class="badge {total_verdict_cls}">{total_verdict_lbl}</span></th>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div class="card">
          <h2 style="margin-top:0">Master Textual Briefing</h2>
          {exec_paras}
          <h3>Foundational Pillars</h3>
          <div class="grid-2">{pillars_html}</div>
          <h3>Internal Structure ({esc(ops.get("frameworkName", "Architecture"))})</h3>
          <ol>{steps_html}</ol>
          {f'<h3>Cross-Stream Synthesis Matrix</h3><div class="grid-2">{cross_syn_html}</div>' if cross_syn_html else ""}
          <div class="grid-2" style="margin-top:14px">
            <div class="card-alt"><strong>Textual &amp; Commentarial Strengths</strong><ul>{strengths_html}</ul></div>
            <div class="card-alt"><strong>Internal Debates &amp; Philosophical Tensions</strong><ul>{debates_html}</ul></div>
          </div>
        </div>

        {"".join(chapters_html)}

        <div class="card">
          <h2 style="margin-top:0">Concept Mind Map</h2>
          <div class="mindmap-tree"><ul>{render_mindmap_html(mindmap)}</ul></div>
        </div>

        <div class="card">
          <h2 style="margin-top:0">Atomic Idea Cards ({len(cards)})</h2>
          <div class="pill-row" style="margin-bottom:12px">
            <button class="pill active" data-card-filter="all">All</button>
            <button class="pill" data-card-filter="mental-model">Mental Models</button>
            <button class="pill" data-card-filter="concept">Concepts</button>
            <button class="pill" data-card-filter="commentary-debate">Commentary Debates</button>
            <button class="pill" data-card-filter="cross-stream">Cross-Stream</button>
          </div>
          <div class="grid-2">{cards_html}</div>
        </div>

        {f'<div class="card"><h2 style="margin-top:0">Authentic Analogies from the Text</h2><div class="grid-2">{analogies_html}</div></div>' if analogies else ""}
        """
        (books_dir / f"{b['slug']}.html").write_text(
            render_shell(b["title"], "../", b["stream"], body), encoding="utf-8"
        )
        built += 1
    return built


def build_streams(manifest: dict, state_books: dict) -> None:
    streams_dir = SITE_DIR / "streams"
    streams_dir.mkdir(parents=True, exist_ok=True)

    for slug, (name, _, _) in STREAM_COLORS.items():
        items = [b for b in manifest["books"] if b["stream"] == slug]
        items.sort(key=lambda x: x["priority_rank"])
        verified = sum(1 for b in items if state_books[b["id"]]["status"] == "verified")
        in_prog = sum(
            1 for b in items if state_books[b["id"]]["status"] == "in_progress"
        )

        rows = []
        for b in items:
            st = state_books[b["id"]]
            status = st["status"]
            chars = st.get("content_chars") or st.get("actual_chars", 0)
            target = b["min_target_chars"]
            smode = st.get("source_mode", "memory_only")
            mlabel = "Web Text" if smode == "web_source" else "Memory+Web"
            if status == "verified":
                action = f'<a class="btn btn-primary" href="../books/{esc(b["slug"])}.html">Read 30%+ Digest →</a>'
                s_badge = '<span class="badge badge-ok">Verified</span>'
            elif status == "in_progress":
                action = f'<span class="mono" style="font-size:0.78rem">{len(st.get("chapters_done", []))}/{b["target_chapters"]} ch</span>'
                s_badge = '<span class="badge badge-warn">In Progress</span>'
            else:
                action = '<span class="mono" style="font-size:0.78rem;color:var(--muted)">Queued</span>'
                s_badge = '<span class="badge">Pending</span>'

            search_blob = f"{b['id']} {b['title']} {b['author_or_translator']} {b['subtheme']} {b['focus_for_lay_liberation']} {mlabel}"
            rows.append(f"""
            <tr data-book-row data-tier="{b["tier"]}" data-status="{status}" data-search-text="{esc(search_blob)}">
              <td class="mono"><strong>{esc(b["id"])}</strong><br><span style="font-size:0.72rem;color:var(--muted)">Tier {b["tier"]} · {mlabel}</span></td>
              <td><strong>{esc(b["title"])}</strong><div style="font-size:0.8rem;color:var(--muted)">{esc(b["author_or_translator"])} · <em>{esc(b["subtheme"])}</em></div></td>
              <td style="font-size:0.84rem">{esc(b["focus_for_lay_liberation"])}</td>
              <td class="mono" style="font-size:0.78rem">{s_badge}<div style="margin-top:4px">{chars:,} / {target:,}</div></td>
              <td>{action}</td>
            </tr>
            """)

        body = f"""
        <div class="card">
          <div class="badge badge-{esc(slug)}">{esc(name)} Stream · {len(items)} Works</div>
          <h1 style="margin:8px 0 6px">{esc(name)} Canon &amp; Chapter Digests</h1>
          <p style="color:var(--muted);margin:0 0 12px">Progress: <strong>{verified}/{len(items)}</strong> verified at &ge;30% character depth ({in_prog} in progress).</p>
          <div class="progress-track"><div class="progress-fill" style="width:{(verified / max(len(items), 1)) * 100:.1f}%"></div></div>
        </div>

        <div class="card">
          <div class="toolbar">
            <input id="canon-search" class="input" type="search" placeholder="Search {esc(name)} titles, authors, commentators..." />
            <div class="pill-row">
              <button class="pill active" data-filter-tier="all">All Tiers</button>
              <button class="pill" data-filter-tier="1">Tier 1</button>
              <button class="pill" data-filter-tier="2">Tier 2</button>
              <button class="pill" data-filter-tier="3">Tier 3</button>
            </div>
            <div class="pill-row">
              <button class="pill active" data-filter-status="all">All Status</button>
              <button class="pill" data-filter-status="verified">Verified</button>
              <button class="pill" data-filter-status="in_progress">In Progress</button>
              <button class="pill" data-filter-status="pending">Pending</button>
            </div>
          </div>

          <div class="table-wrap">
            <table>
              <thead><tr><th>ID / Tier</th><th>Work &amp; Commentator</th><th>Lay Liberation Focus</th><th>30% Volume</th><th>Page</th></tr></thead>
              <tbody>{"".join(rows)}</tbody>
            </table>
          </div>
        </div>
        """
        (streams_dir / f"{slug}.html").write_text(
            render_shell(f"{name} Canon", "../", slug, body), encoding="utf-8"
        )


def build_index(manifest: dict, state_books: dict, protocols_data: dict) -> None:
    books = manifest["books"]
    total = len(books)
    verified = sum(1 for b in books if state_books[b["id"]]["status"] == "verified")
    in_prog = sum(1 for b in books if state_books[b["id"]]["status"] == "in_progress")
    total_chars = sum(
        state_books[b["id"]].get("content_chars")
        or state_books[b["id"]].get("actual_chars", 0)
        for b in books
    )
    target_chars = sum(b["min_target_chars"] for b in books)

    stream_cards = []
    for slug, (name, _, _) in STREAM_COLORS.items():
        s_items = [b for b in books if b["stream"] == slug]
        s_ver = sum(1 for b in s_items if state_books[b["id"]]["status"] == "verified")
        stream_cards.append(f"""
        <div class="card">
          <div class="badge badge-{esc(slug)}">{esc(name)}</div>
          <h3 style="margin:8px 0 4px">{s_ver} / {len(s_items)} Verified</h3>
          <div class="progress-track" style="margin:8px 0 12px"><div class="progress-fill" style="width:{(s_ver / max(len(s_items), 1)) * 100:.1f}%"></div></div>
          <a class="btn" href="streams/{esc(slug)}.html">Open {esc(name)} Library →</a>
        </div>
        """)

    verified_links = []
    for b in books:
        if state_books[b["id"]]["status"] == "verified":
            st_b = state_books[b["id"]]
            c_ch = st_b.get("content_chars") or st_b.get("actual_chars", 0)
            sm_b = st_b.get("source_mode", "memory_only")
            verified_links.append(
                f'<li><a href="books/{esc(b["slug"])}.html"><strong>[{esc(b["id"])}] {esc(b["title"])}</strong></a> — {c_ch:,} prose chars ({esc(sm_b)})</li>'
            )

    proto_links = "".join(
        f'<div class="card-alt"><strong><a href="protocols/{esc(p["slug"])}.html">{esc(p["title"])}</a></strong><div style="font-size:0.82rem;color:var(--muted);margin-top:4px">{esc(p["summary"])}</div></div>'
        for p in protocols_data["protocols"]
    )

    stream_cards_html = "".join(stream_cards)
    verified_section_html = (
        "<ul>" + "".join(verified_links) + "</ul>"
        if verified_links
        else '<p style="color:var(--muted)">Run the resumable pipeline (<code>pipeline/workflow_batch.py</code>) to generate verified book HTML pages batch by batch.</p>'
    )
    body = f"""
    <div class="card">
      <div class="badge">LAY LIBERATION KNOWLEDGE BASE · PRE-APP STATIC BUILD</div>
      <h1 style="margin:8px 0 6px">Unified Liberation Practice &amp; {total}-Book Canon</h1>
      <p style="color:var(--muted);margin:0 0 14px">
        Synthesizing Yoga, Tantra, Kashmir Shaivism, Buddhism, and Stoicism around a <strong>2h weekday / 6h weekend</strong> schedule using <strong>neutral first-person awareness phrasing</strong>.
      </p>
      <div class="grid-3">
        <div class="card-alt"><div class="mono" style="font-size:0.75rem;color:var(--muted)">CANON SYNTHESIS</div><strong style="font-size:1.25rem">{verified} / {total} Books</strong><div style="font-size:0.8rem;color:var(--muted)">{in_prog} in progress</div></div>
        <div class="card-alt"><div class="mono" style="font-size:0.75rem;color:var(--muted)">GENERATED VOLUME (&ge;30% RULE)</div><strong style="font-size:1.25rem">{total_chars:,} chars</strong><div style="font-size:0.8rem;color:var(--muted)">Target: {target_chars:,} chars</div></div>
        <div class="card-alt"><div class="mono" style="font-size:0.75rem;color:var(--muted)">PRACTICE PROTOCOLS</div><strong style="font-size:1.25rem">{len(protocols_data["protocols"])} Dossiers</strong><div style="font-size:0.8rem;color:var(--muted)">Steps · Physiology · Precautions</div></div>
      </div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        <h2 style="margin:0">Practical Execution &amp; Safety Dossiers</h2>
        <a class="btn btn-primary" href="protocols/index.html">Explore All Protocols →</a>
      </div>
      <div class="grid-2">{proto_links}</div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        <h2 style="margin:0">5-Stream Strategy &amp; 12 Modular SVG Diagrams</h2>
        <a class="btn" href="strategy.html">View All 12 Diagrams →</a>
      </div>
      <p style="font-size:0.9rem;color:var(--muted);margin:0">Macro-to-sub-node causal architectures, Near-Enemy guardrails, and ontological reconciliation across all five streams.</p>
    </div>

    <h2 style="margin:18px 0 10px">Streams ({total} Verified Sources)</h2>
    <div class="grid-5">{stream_cards_html}</div>

    <div class="card" style="margin-top:18px">
      <h2 style="margin-top:0">Completed &ge;30% Chapter-by-Chapter Books ({len(verified_links)})</h2>
      {verified_section_html}
    </div>
    """
    (SITE_DIR / "index.html").write_text(
        render_shell("Overview", "", "home", body), encoding="utf-8"
    )


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    state_books = json.loads(STATE_PATH.read_text(encoding="utf-8"))["books"]
    protocols_data = json.loads(PROTOCOLS_PATH.read_text(encoding="utf-8"))

    (SITE_DIR / "assets").mkdir(parents=True, exist_ok=True)
    (SITE_DIR / "assets" / "styles.css").write_text(STYLES_CSS, encoding="utf-8")
    (SITE_DIR / "assets" / "app.js").write_text(APP_JS, encoding="utf-8")

    build_protocols(protocols_data)
    build_strategy_page()
    books_built = build_book_pages(manifest, state_books)
    build_streams(manifest, state_books)
    build_index(manifest, state_books, protocols_data)
    print(
        f"Static HTML site rebuilt in {SITE_DIR}: {books_built} book pages, {len(protocols_data['protocols'])} protocol pages, 5 stream portals."
    )


if __name__ == "__main__":
    main()
