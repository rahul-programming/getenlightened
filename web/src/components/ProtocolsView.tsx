import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { ProtocolItem } from "../types";

export function ProtocolsView({ protocols }: { protocols: ProtocolItem[] }) {
  const [selectedId, setSelectedId] = useState(protocols[0]?.id || "");
  const active = protocols.find((p) => p.id === selectedId) || protocols[0];

  if (!active) {
    return (
      <div className="wide-measure">
        <div className="card">Loading practice protocols...</div>
      </div>
    );
  }

  return (
    <div className="wide-measure">
      <div className="card">
        <div className="badge">PRACTICAL EXECUTION &amp; SAFETY DOSSIERS</div>
        <h1 style={{ margin: "8px 0 6px", fontSize: "1.55rem" }}>
          Lay Practice Protocols &amp; Safeguards
        </h1>
        <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.92rem" }}>
          Grounded in classical sources and modern physiology, designed around 2h weekday / 6h weekend blocks
          using neutral first-person awareness phrasing.
        </p>
      </div>

      <div className="pill-tabs">
        {protocols.map((p) => (
          <button
            key={p.id}
            className={`icon-btn ${p.id === active.id ? "active" : ""}`}
            onClick={() => setSelectedId(p.id)}
          >
            {p.title}
          </button>
        ))}
      </div>

      <div className="card">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          <span className="badge">{active.category}</span>
          {active.canonRefs.map((ref) => (
            <span key={ref} className="badge mono">
              {ref}
            </span>
          ))}
        </div>
        <h2 style={{ margin: "4px 0 6px" }}>{active.title}</h2>
        <p style={{ color: "var(--muted)", marginTop: 0 }}>{active.summary}</p>

        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 14 }}>
          {active.steps.map((st, idx) => (
            <div key={idx} className="card-alt">
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                <strong>
                  {idx + 1}. {st.phase}
                </strong>
                <span className="mono" style={{ fontSize: "0.78rem", color: "var(--accent)" }}>
                  {st.timing}
                </span>
              </div>
              <p style={{ margin: "8px 0 6px", fontSize: "0.92rem" }}>{st.instruction}</p>
              <div style={{ fontSize: "0.84rem", color: "var(--muted)", marginBottom: 4 }}>
                <strong>Why it works:</strong> {st.mechanism}
              </div>
              <div style={{ fontSize: "0.84rem", color: "var(--warn)" }}>
                <strong>Precaution:</strong> {st.precaution}
              </div>
            </div>
          ))}
        </div>

        {active.contraindications && active.contraindications.length > 0 && (
          <div className="card-alt" style={{ marginTop: 16, borderLeft: "3px solid var(--warn)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: "var(--warn)" }}>
              <AlertTriangle size={15} /> Contraindications &amp; Red Flags
            </div>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: "0.86rem" }}>
              {active.contraindications.map((c, i) => (
                <li key={i} style={{ marginBottom: 4 }}>
                  {c}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
