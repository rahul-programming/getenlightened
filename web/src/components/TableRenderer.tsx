import { useMemo, useState } from "react";
import type { BookTable } from "../types";

export function TableRenderer({ table }: { table?: BookTable }) {
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const sortedRows = useMemo(() => {
    if (!table?.rows) return [];
    if (sortCol === null) return table.rows;
    return [...table.rows].sort((a, b) => {
      const av = a[sortCol] ?? "";
      const bv = b[sortCol] ?? "";
      if (typeof av === "number" && typeof bv === "number") {
        return sortAsc ? av - bv : bv - av;
      }
      return sortAsc
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [table, sortCol, sortAsc]);

  if (!table || !table.headers?.length || !table.rows?.length) return null;

  const toggleSort = (idx: number) => {
    if (sortCol === idx) {
      setSortAsc((prev) => !prev);
    } else {
      setSortCol(idx);
      setSortAsc(true);
    }
  };

  return (
    <div className="card-alt" data-no-swipe="true" style={{ marginTop: 18 }}>
      <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)", marginBottom: 4 }}>
        STRUCTURED TABLE
      </div>
      <div style={{ fontWeight: 700, fontSize: "0.98rem", marginBottom: table.caption ? 4 : 10 }}>
        {table.title}
      </div>
      {table.caption && (
        <div style={{ fontSize: "0.84rem", color: "var(--muted)", marginBottom: 10 }}>
          {table.caption}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {table.headers.map((h, i) => (
                <th
                  key={i}
                  onClick={() => toggleSort(i)}
                  style={{ cursor: "pointer", userSelect: "none", whiteSpace: "nowrap" }}
                  title="Click to sort column"
                >
                  {h} {sortCol === i ? (sortAsc ? "▲" : "▼") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td key={cIdx}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
