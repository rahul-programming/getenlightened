import { ArrowRight, RotateCw } from "lucide-react";
import type { BookDiagram, ComparisonSide } from "../types";

const COLOR_MAP: Record<string, string> = {
  amber: "#d97706",
  blue: "#2563eb",
  purple: "#7c3aed",
  emerald: "#059669",
  rose: "#e11d48",
  teal: "#0d9488",
  slate: "#475569",
};

function accentFor(color?: string): string {
  return (color && COLOR_MAP[color.toLowerCase()]) || "var(--accent)";
}

export function DiagramRenderer({ diagram }: { diagram?: BookDiagram }) {
  if (!diagram || !diagram.type) return null;

  return (
    <div className="card-alt" style={{ marginTop: 18 }}>
      <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)", marginBottom: 4 }}>
        CONCEPTUAL DIAGRAM · {diagram.type.toUpperCase()}
      </div>
      <div style={{ fontWeight: 700, marginBottom: diagram.caption ? 4 : 10, fontSize: "0.98rem" }}>
        {diagram.title}
      </div>
      {diagram.caption && (
        <div style={{ fontSize: "0.84rem", color: "var(--muted)", marginBottom: 12 }}>
          {diagram.caption}
        </div>
      )}

      {(diagram.type === "flow" || diagram.type === "cycle" || diagram.type === "timeline") &&
        diagram.nodes && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "stretch" }}>
            {diagram.nodes.map((n, i) => {
              const title = n.label || n.title || `Step ${i + 1}`;
              const desc = n.sublabel || n.detail || n.description || "";
              const borderCol = accentFor(n.color);
              const hasNext = i < (diagram.nodes?.length || 0) - 1;
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, flex: "1 1 200px" }}>
                  <div
                    style={{
                      flex: 1,
                      height: "100%",
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      borderTop: `3px solid ${borderCol}`,
                      borderRadius: 8,
                      padding: "10px 12px",
                    }}
                  >
                    <div className="mono" style={{ fontSize: "0.7rem", color: borderCol, fontWeight: 700 }}>
                      {diagram.type === "cycle"
                        ? `PHASE ${i + 1}`
                        : diagram.type === "timeline"
                        ? `STAGE ${i + 1}`
                        : `STEP ${i + 1}`}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: "0.88rem", marginTop: 2 }}>{title}</div>
                    {desc && (
                      <div style={{ fontSize: "0.81rem", color: "var(--muted)", marginTop: 5, lineHeight: 1.45 }}>
                        {desc}
                      </div>
                    )}
                  </div>
                  {hasNext && (
                    <span style={{ color: "var(--muted)", flexShrink: 0 }} aria-hidden="true">
                      <ArrowRight size={15} />
                    </span>
                  )}
                  {!hasNext && diagram.type === "cycle" && (
                    <span
                      style={{ color: "var(--accent)", flexShrink: 0 }}
                      title="Cycles back to Phase 1"
                      aria-hidden="true"
                    >
                      <RotateCw size={15} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

      {diagram.type === "matrix" && diagram.quadrants && (
        <div className="grid-2">
          {diagram.quadrants.map((q, i) => {
            const title = q.title || q.label || `Quadrant ${i + 1}`;
            const desc = q.description || q.detail || "";
            const borderCol = accentFor(q.color);
            return (
              <div
                key={i}
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderLeft: `4px solid ${borderCol}`,
                  borderRadius: 8,
                  padding: "11px 13px",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>{title}</div>
                {desc && (
                  <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 5, lineHeight: 1.45 }}>
                    {desc}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {diagram.type === "comparison" && diagram.comparison && (
        <div className="grid-2">
          {[diagram.comparison.sideA, diagram.comparison.sideB].map((side: ComparisonSide, i) => {
            const list = side.items || side.points || [];
            return (
              <div
                key={i}
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderTop: `3px solid ${i === 0 ? "#2563eb" : "#d97706"}`,
                  borderRadius: 8,
                  padding: "12px 14px",
                }}
              >
                {side.badge && (
                  <span className="badge" style={{ marginBottom: 6 }}>
                    {side.badge}
                  </span>
                )}
                <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>{side.title}</div>
                {side.subtitle && (
                  <div style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 2, marginBottom: 8 }}>
                    {side.subtitle}
                  </div>
                )}
                <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: "0.83rem", color: "var(--text)" }}>
                  {list.map((pt, j) => (
                    <li key={j} style={{ marginBottom: 4 }}>
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
