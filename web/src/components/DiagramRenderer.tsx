import type { BookDiagram } from "../types";

export function DiagramRenderer({ diagram }: { diagram?: BookDiagram }) {
  if (!diagram || !diagram.type) return null;

  return (
    <div className="card-alt" style={{ marginTop: 14 }}>
      <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)", marginBottom: 6 }}>
        CONCEPTUAL DIAGRAM · {diagram.type.toUpperCase()}
      </div>
      <div style={{ fontWeight: 700, marginBottom: 10, fontSize: "0.94rem" }}>{diagram.title}</div>

      {(diagram.type === "flow" || diagram.type === "cycle" || diagram.type === "timeline") &&
        diagram.nodes && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "stretch" }}>
            {diagram.nodes.map((n, i) => (
              <div
                key={i}
                style={{
                  flex: "1 1 170px",
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: "8px 10px",
                }}
              >
                <div className="mono" style={{ fontSize: "0.72rem", color: "var(--accent)", fontWeight: 700 }}>
                  {diagram.type === "cycle" ? `PHASE ${i + 1}` : `STEP ${i + 1}`}
                </div>
                <div style={{ fontWeight: 600, fontSize: "0.85rem", marginTop: 2 }}>{n.label}</div>
                {n.detail && (
                  <div style={{ fontSize: "0.79rem", color: "var(--muted)", marginTop: 4 }}>{n.detail}</div>
                )}
              </div>
            ))}
          </div>
        )}

      {diagram.type === "matrix" && diagram.quadrants && (
        <div className="grid-2">
          {diagram.quadrants.map((q, i) => (
            <div
              key={i}
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "10px 12px",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: "0.86rem" }}>{q.label}</div>
              {q.detail && (
                <div style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 4 }}>{q.detail}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {diagram.type === "comparison" && diagram.comparison && (
        <div className="grid-2">
          {[diagram.comparison.sideA, diagram.comparison.sideB].map((side, i) => (
            <div
              key={i}
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "10px 12px",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: "0.88rem", marginBottom: 6 }}>{side.title}</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.82rem", color: "var(--muted)" }}>
                {side.points.map((pt, j) => (
                  <li key={j} style={{ marginBottom: 4 }}>
                    {pt}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
