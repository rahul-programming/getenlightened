import { useMemo, useState } from "react";
import { Bookmark, BookOpen, CheckCircle2, Clock, Database, Grid3X3, List, X } from "lucide-react";
import type { CatalogBook, StreamSlug } from "../types";

export interface BookMarker {
  chIndex: number;
  tab: string;
  scrollY: number;
  updatedAt: number;
}

export function getBookMarker(bookId: string): BookMarker | null {
  try {
    const raw = localStorage.getItem(`ge_book_marker_${bookId}`);
    if (raw) return JSON.parse(raw) as BookMarker;
    const legacy = localStorage.getItem(`ge_last_ch_${bookId}`);
    if (legacy !== null) {
      return { chIndex: Number(legacy) || 0, tab: "chapters", scrollY: 0, updatedAt: 0 };
    }
    return null;
  } catch {
    return null;
  }
}

interface Props {
  books: CatalogBook[];
  activeStream: StreamSlug | "all";
  activeSubtheme: string;
  searchQuery: string;
  cachedBookIds: Set<string>;
  onOpenBook: (bookId: string) => void;
  onClearSubtheme: () => void;
  onClearSearch: () => void;
}

export function LibraryView({
  books,
  activeStream,
  activeSubtheme,
  searchQuery,
  cachedBookIds,
  onOpenBook,
  onClearSubtheme,
  onClearSearch,
}: Props) {
  const [tierFilter, setTierFilter] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const stats = useMemo(() => {
    const verified = books.filter((b) => b.status === "verified");
    const totalProse = verified.reduce((acc, b) => acc + (b.contentChars || 0), 0);
    return {
      total: books.length,
      verified: verified.length,
      cached: cachedBookIds.size,
      totalProse,
    };
  }, [books, cachedBookIds]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books
      .filter((b) => {
        if (activeStream !== "all" && b.stream !== activeStream) return false;
        if (activeSubtheme && b.subtheme !== activeSubtheme) return false;
        if (tierFilter && b.tier !== tierFilter) return false;
        if (statusFilter !== "all" && b.status !== statusFilter) return false;
        if (q) {
          const hay = `${b.id} ${b.title} ${b.author} ${b.streamName} ${b.subtheme} ${b.focus}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === "verified" && b.status !== "verified") return -1;
        if (b.status === "verified" && a.status !== "verified") return 1;
        return a.priorityRank - b.priorityRank;
      });
  }, [books, activeStream, activeSubtheme, tierFilter, statusFilter, searchQuery]);

  return (
    <div className="wide-measure">
      <div className="card">
        <div className="badge">UNIFIED CONTEMPLATIVE CANON · GITHUB PAGES EDITION</div>
        <h1 style={{ margin: "8px 0 6px", fontSize: "1.55rem" }}>
          All Books &amp; Cross-Stream Library
        </h1>
        <p style={{ color: "var(--muted)", margin: "0 0 14px", fontSize: "0.92rem" }}>
          Browse by tradition and sub-category from the top menu, search inline, and resume any book right at
          your last chapter marker.
        </p>
        <div className="grid-4">
          <div className="card-alt">
            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
              VERIFIED BOOKS
            </div>
            <strong style={{ fontSize: "1.15rem" }}>
              {stats.verified} / {stats.total}
            </strong>
          </div>
          <div className="card-alt">
            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
              LOCAL CACHE
            </div>
            <strong style={{ fontSize: "1.15rem" }}>{stats.cached} Book(s)</strong>
          </div>
          <div className="card-alt">
            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
              VERIFIED PROSE
            </div>
            <strong style={{ fontSize: "1.15rem" }}>{stats.totalProse.toLocaleString()} ch</strong>
          </div>
          <div className="card-alt">
            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
              DEPTH STANDARD
            </div>
            <strong style={{ fontSize: "1.15rem" }}>≥30% / Chapter</strong>
          </div>
        </div>
      </div>

      <div className="card">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <span className="mono" style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
              Showing <strong>{filtered.length}</strong> of {books.length} works
            </span>
            {activeSubtheme && (
              <button className="icon-btn active" onClick={onClearSubtheme} title="Clear sub-category">
                {activeSubtheme} <X size={13} />
              </button>
            )}
            {searchQuery.trim() && (
              <button className="icon-btn active" onClick={onClearSearch} title="Clear search">
                Search: &ldquo;{searchQuery.trim()}&rdquo; <X size={13} />
              </button>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(Number(e.target.value))}
              aria-label="Filter by tier"
              className="icon-btn"
            >
              <option value={0}>All Tiers</option>
              <option value={1}>Tier 1 (Core)</option>
              <option value={2}>Tier 2 (Deep)</option>
              <option value={3}>Tier 3 (Breadth)</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="icon-btn"
            >
              <option value="all">All Statuses</option>
              <option value="verified">Ready to Read</option>
              <option value="pending">Queued</option>
            </select>

            <div style={{ display: "flex", gap: 4 }}>
              <button
                className={`icon-btn ${viewMode === "grid" ? "active" : ""}`}
                onClick={() => setViewMode("grid")}
                title="Grid View"
              >
                <Grid3X3 size={15} />
              </button>
              <button
                className={`icon-btn ${viewMode === "list" ? "active" : ""}`}
                onClick={() => setViewMode("list")}
                title="List View"
              >
                <List size={15} />
              </button>
            </div>
          </div>
        </div>

        {viewMode === "grid" ? (
          <div className="grid-2">
            {filtered.map((b) => {
              const isReady = b.status === "verified";
              const isCached = cachedBookIds.has(b.id);
              const marker = getBookMarker(b.id);
              return (
                <div
                  key={b.id}
                  className="card-alt"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 10,
                    opacity: isReady ? 1 : 0.78,
                  }}
                >
                  <div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                      <span className={`badge stream-${b.stream}`}>{b.streamName}</span>
                      <span className="badge mono">
                        {b.id} · T{b.tier}
                      </span>
                      {isReady ? (
                        <span className="badge badge-ok">
                          <CheckCircle2 size={12} /> Ready
                        </span>
                      ) : (
                        <span className="badge">
                          <Clock size={12} /> Queued
                        </span>
                      )}
                      {isCached && (
                        <span className="badge badge-ok">
                          <Database size={12} /> Cached
                        </span>
                      )}
                      {marker && (
                        <span className="badge">
                          <Bookmark size={12} /> Marker: Ch.{marker.chIndex + 1}/{b.targetChapters}
                        </span>
                      )}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: "1rem", marginBottom: 2 }}>{b.title}</div>
                    <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginBottom: 6 }}>
                      {b.author} · <em>{b.subtheme}</em>
                    </div>
                    <div style={{ fontSize: "0.84rem", color: "var(--text)" }}>{b.focus}</div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      borderTop: "1px solid var(--border)",
                      paddingTop: 8,
                      marginTop: 4,
                    }}
                  >
                    <span className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                      {isReady
                        ? `${b.contentChars.toLocaleString()} prose chars · ${b.targetChapters} ch`
                        : `${b.targetChapters} ch · min ${b.minTargetChars.toLocaleString()} ch`}
                    </span>
                    {isReady ? (
                      <button className="icon-btn active" onClick={() => onOpenBook(b.id)}>
                        <BookOpen size={14} /> {marker ? `Resume Ch.${marker.chIndex + 1}` : "Read"}
                      </button>
                    ) : (
                      <span className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                        Not yet generated
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Title &amp; Author</th>
                  <th>Sub-Category</th>
                  <th>Progress / Marker</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => {
                  const isReady = b.status === "verified";
                  const marker = getBookMarker(b.id);
                  return (
                    <tr key={b.id}>
                      <td className="mono">
                        <strong>{b.id}</strong>
                        <div style={{ fontSize: "0.72rem", color: "var(--muted)" }}>T{b.tier}</div>
                      </td>
                      <td>
                        <strong>{b.title}</strong>
                        <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>{b.author}</div>
                      </td>
                      <td style={{ fontSize: "0.82rem" }}>{b.subtheme}</td>
                      <td className="mono" style={{ fontSize: "0.76rem" }}>
                        {isReady ? `${b.contentChars.toLocaleString()} ch` : `Queued (${b.targetChapters} ch)`}
                        {marker && <div>Marker: Ch.{marker.chIndex + 1}</div>}
                      </td>
                      <td>
                        {isReady ? (
                          <button className="icon-btn active" onClick={() => onOpenBook(b.id)}>
                            {marker ? `Ch.${marker.chIndex + 1}` : "Open"}
                          </button>
                        ) : (
                          <span className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                            Queued
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
