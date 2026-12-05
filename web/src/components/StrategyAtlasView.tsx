import { useState } from "react";
import type { StrategyPayload } from "../types";

export function StrategyAtlasView({ strategy }: { strategy: StrategyPayload | null }) {
  const [selectedDiag, setSelectedDiag] = useState(0);

  if (!strategy) {
    return (
      <div className="wide-measure">
        <div className="card">Loading 12-SVG Strategy Atlas...</div>
      </div>
    );
  }

  const activeDiagram = strategy.diagrams[selectedDiag] || strategy.diagrams[0];

  return (
    <div className="wide-measure">
      <div className="card">
        <div className="badge">12 MODULAR SVG ARCHITECTURES · UNIFIED SYNTHESIS</div>
        <h1 style={{ margin: "8px 0 6px", fontSize: "1.55rem" }}>{strategy.title}</h1>
        <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.92rem" }}>
          Interactive explorer for all 12 modular diagrams comparing Yoga, Tantra, Kashmir Shaivism, Buddhism,
          and Stoicism—cached locally for instant switching.
        </p>
      </div>

      {activeDiagram && (
        <div className="card">
          <div className="pill-tabs">
            {strategy.diagrams.map((d, idx) => (
              <button
                key={d.filename}
                className={`icon-btn ${idx === selectedDiag ? "active" : ""}`}
                onClick={() => setSelectedDiag(idx)}
              >
                {idx + 1}. {d.title}
              </button>
            ))}
          </div>

          <h2 style={{ margin: "4px 0 10px", fontSize: "1.15rem" }}>{activeDiagram.title}</h2>
          <div
            style={{
              background: "#ffffff",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: 12,
              overflowX: "auto",
            }}
          >
            <img
              src={`./${activeDiagram.path}`}
              alt={activeDiagram.title}
              loading="lazy"
              style={{ width: "100%", height: "auto", display: "block", minWidth: 540 }}
            />
          </div>
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Synthesis Strategy Reference Sections</h2>
        {strategy.sections.map((sec, i) => (
          <details key={i} open={i < 2} style={{ marginBottom: 12, borderBottom: "1px solid var(--border)", paddingBottom: 10 }}>
            <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: "1rem", padding: "4px 0" }}>
              {sec.title}
            </summary>
            <pre
              style={{
                whiteSpace: "pre-wrap",
                fontFamily: "var(--ui-font)",
                fontSize: "0.86rem",
                lineHeight: 1.6,
                color: "var(--text)",
                margin: "8px 0 0",
              }}
            >
              {sec.markdown}
            </pre>
          </details>
        ))}
      </div>
    </div>
  );
}
