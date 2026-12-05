import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Search, X } from "lucide-react";
import type { CatalogBook } from "../types";

interface Props {
  open: boolean;
  books: CatalogBook[];
  onClose: () => void;
  onSelectBook: (bookId: string) => void;
}

export function CommandSearch({ open, books, onClose, onSelectBook }: Props) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? books.filter((b) =>
          `${b.id} ${b.title} ${b.author} ${b.streamName} ${b.subtheme} ${b.focus}`.toLowerCase().includes(q)
        )
      : books.filter((b) => b.status === "verified").concat(books.filter((b) => b.status !== "verified"));
    return list.slice(0, 20);
  }, [books, query]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Search size={16} color="var(--muted)" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any of 324 works by ID, title, author, or theme..."
            style={{
              flex: 1,
              border: "none",
              outline: "none",
              background: "transparent",
              color: "var(--text)",
              fontSize: "0.95rem",
            }}
          />
          <button className="icon-btn" onClick={onClose} aria-label="Close search">
            <X size={15} />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {matches.map((b) => {
            const ready = b.status === "verified";
            return (
              <button
                key={b.id}
                className="nav-item"
                style={{
                  border: "1px solid var(--border)",
                  opacity: ready ? 1 : 0.68,
                  cursor: ready ? "pointer" : "not-allowed",
                }}
                disabled={!ready}
                onClick={() => {
                  onSelectBook(b.id);
                  onClose();
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>
                    <span className="mono" style={{ marginRight: 6 }}>
                      [{b.id}]
                    </span>
                    {b.title}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                    {b.streamName} · Tier {b.tier} · {b.author}
                  </div>
                </div>
                <span className={`badge ${ready ? "badge-ok" : ""}`}>
                  {ready ? <BookOpen size={12} /> : "Queued"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
