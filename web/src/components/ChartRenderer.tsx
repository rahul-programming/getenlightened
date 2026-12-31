import type { BookChart } from "../types";

const PALETTE = [
  "#7c3f1d",
  "#2563eb",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#0d9488",
  "#e11d48",
  "#475569",
];

function colorAt(idx: number, override?: string): string {
  return override || PALETTE[idx % PALETTE.length];
}

function wrapSvgLabel(label: string, maxChars = 16): string[] {
  const words = label.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ` ${w}`;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function ChartRenderer({ chart }: { chart?: BookChart }) {
  if (!chart || !chart.data || chart.data.length === 0) return null;

  const maxVal = Math.max(...chart.data.map((d) => Math.max(0, d.value)), 1);
  const totalVal = chart.data.reduce((s, d) => s + Math.max(0, d.value), 0) || 1;
  const unit = chart.unit ? ` ${chart.unit}` : "";

  return (
    <div className="card-alt" data-no-swipe="true" style={{ marginTop: 18 }}>
      <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)", marginBottom: 4 }}>
        DATA CHART · {chart.type.replace("_", " ").toUpperCase()}
      </div>
      <div style={{ fontWeight: 700, fontSize: "0.98rem", marginBottom: chart.caption ? 4 : 10 }}>
        {chart.title}
      </div>
      {chart.caption && (
        <div style={{ fontSize: "0.84rem", color: "var(--muted)", marginBottom: 12, lineHeight: 1.45 }}>
          {chart.caption}
        </div>
      )}

      {(chart.type === "horizontal_bar" || chart.type === "stacked_bar" || chart.type === "bar") && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {chart.type === "stacked_bar" && (
            <div
              style={{
                display: "flex",
                height: 22,
                borderRadius: 6,
                overflow: "hidden",
                border: "1px solid var(--border)",
              }}
            >
              {chart.data.map((d, i) => (
                <div
                  key={i}
                  title={`${d.label}: ${d.value}${unit}`}
                  style={{
                    width: `${(Math.max(0, d.value) / totalVal) * 100}%`,
                    background: colorAt(i, d.color),
                  }}
                />
              ))}
            </div>
          )}

          {chart.type === "bar" && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${Math.min(chart.data.length, 4)}, minmax(0, 1fr))`,
                gap: 12,
                alignItems: "end",
                paddingTop: 12,
                borderBottom: "1px solid var(--border)",
                paddingBottom: 10,
              }}
            >
              {chart.data.map((d, i) => {
                const hPct = Math.max(4, Math.round((Math.max(0, d.value) / maxVal) * 100));
                const col = colorAt(i, d.color);
                return (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 6,
                      minWidth: 0,
                    }}
                  >
                    <span className="mono" style={{ fontSize: "0.78rem", color: "var(--text)", fontWeight: 700 }}>
                      {d.value.toLocaleString()}
                      {unit}
                    </span>
                    <div
                      style={{
                        width: "100%",
                        maxWidth: 64,
                        height: 110,
                        display: "flex",
                        alignItems: "flex-end",
                        justifyContent: "center",
                      }}
                    >
                      <div
                        style={{
                          width: "100%",
                          height: `${hPct}%`,
                          background: col,
                          borderRadius: "6px 6px 2px 2px",
                        }}
                      />
                    </div>
                    <div
                      style={{
                        fontSize: "0.78rem",
                        color: "var(--muted)",
                        textAlign: "center",
                        lineHeight: 1.35,
                        wordBreak: "break-word",
                      }}
                    >
                      {d.label}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {chart.type !== "bar" &&
            chart.data.map((d, i) => {
              const pct = Math.round((Math.max(0, d.value) / maxVal) * 100);
              const sharePct = Math.round((Math.max(0, d.value) / totalVal) * 100);
              const col = colorAt(i, d.color);
              return (
                <div key={i}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: 10,
                      fontSize: "0.84rem",
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "flex-start", gap: 6, fontWeight: 600, lineHeight: 1.35 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          marginTop: 4,
                          borderRadius: 2,
                          background: col,
                          flexShrink: 0,
                          display: "inline-block",
                        }}
                      />
                      <span>{d.label}</span>
                    </span>
                    <span className="mono" style={{ color: "var(--muted)", whiteSpace: "nowrap", flexShrink: 0 }}>
                      {d.value.toLocaleString()}
                      {unit} {chart.type === "stacked_bar" ? `(${sharePct}%)` : ""}
                    </span>
                  </div>
                  {chart.type === "horizontal_bar" && (
                    <div
                      style={{
                        width: "100%",
                        height: 10,
                        borderRadius: 5,
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: col,
                          borderRadius: 4,
                        }}
                      />
                    </div>
                  )}
                  {d.note && (
                    <div style={{ fontSize: "0.78rem", color: "var(--muted)", marginTop: 3, lineHeight: 1.4 }}>
                      {d.note}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {chart.type === "line" && (
        <div style={{ overflowX: "auto" }}>
          {(() => {
            const width = Math.max(420, chart.data.length * 105);
            const padX = 48;
            const stepX = chart.data.length > 1 ? (width - padX * 2) / (chart.data.length - 1) : 0;
            const pts = chart.data.map((d, i) => ({
              x: padX + i * stepX,
              y: 140 - (Math.max(0, d.value) / maxVal) * 108,
              d,
              lines: wrapSvgLabel(d.label, 14),
            }));
            const maxLines = Math.max(...pts.map((p) => p.lines.length), 1);
            const svgH = 166 + maxLines * 14;
            const poly = pts.map((p) => `${p.x},${p.y}`).join(" ");
            return (
              <svg
                viewBox={`0 0 ${width} ${svgH}`}
                style={{ width: "100%", display: "block" }}
                role="img"
                aria-label={chart.title}
              >
                <line x1={padX - 12} y1={140} x2={width - padX + 12} y2={140} stroke="var(--border)" strokeWidth="1" />
                <polyline fill="none" stroke="var(--accent)" strokeWidth="2.5" points={poly} />
                {pts.map((p, i) => (
                  <g key={i}>
                    <circle cx={p.x} cy={p.y} r={4.5} fill={colorAt(i, p.d.color)} />
                    <text
                      x={p.x}
                      y={p.y - 10}
                      textAnchor="middle"
                      fill="var(--text)"
                      fontSize="11"
                      fontFamily="ui-monospace, monospace"
                    >
                      {p.d.value.toLocaleString()}
                      {unit}
                    </text>
                    <text x={p.x} y={158} textAnchor="middle" fill="var(--muted)" fontSize="11">
                      {p.lines.map((ln, li) => (
                        <tspan key={li} x={p.x} dy={li === 0 ? 0 : 14}>
                          {ln}
                        </tspan>
                      ))}
                    </text>
                  </g>
                ))}
              </svg>
            );
          })()}
        </div>
      )}

      {chart.type === "donut" && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 18, alignItems: "center" }}>
          <svg viewBox="0 0 140 140" width={136} height={136} role="img" aria-label={chart.title} style={{ flexShrink: 0 }}>
            {(() => {
              const r = 50;
              const c = 2 * Math.PI * r;
              let offset = 0;
              return chart.data.map((d, i) => {
                const frac = Math.max(0, d.value) / totalVal;
                const dash = frac * c;
                const el = (
                  <circle
                    key={i}
                    cx={70}
                    cy={70}
                    r={r}
                    fill="none"
                    stroke={colorAt(i, d.color)}
                    strokeWidth={22}
                    strokeDasharray={`${dash} ${c - dash}`}
                    strokeDashoffset={-offset}
                    transform="rotate(-90 70 70)"
                  />
                );
                offset += dash;
                return el;
              });
            })()}
          </svg>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: "1 1 200px", minWidth: 0 }}>
            {chart.data.map((d, i) => {
              const pct = Math.round((Math.max(0, d.value) / totalVal) * 100);
              return (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 10,
                    fontSize: "0.85rem",
                    lineHeight: 1.35,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "flex-start", gap: 6 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        marginTop: 4,
                        borderRadius: 2,
                        background: colorAt(i, d.color),
                        flexShrink: 0,
                        display: "inline-block",
                      }}
                    />
                    <span>{d.label}</span>
                  </span>
                  <span className="mono" style={{ color: "var(--muted)", whiteSpace: "nowrap", flexShrink: 0 }}>
                    {d.value.toLocaleString()}
                    {unit} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
