import { useMemo, useState } from "react";
import { Bookmark, BookmarkCheck, BookmarkPlus, BookOpen, CheckCircle2, Circle, Grid3X3, Heart, List, Search, X } from "lucide-react";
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
  activeShelf: "all" | "reading" | "completed" | "favourites";
  readingIds: string[];
  completedIds: string[];
  favouriteIds: string[];
  searchQuery: string;
  cachedBookIds: Set<string>;
  onSearchChange: (value: string) => void;
  onOpenBook: (bookId: string) => void;
  onToggleReading: (bookId: string) => void;
  onToggleCompleted: (bookId: string) => void;
  onToggleFavourite: (bookId: string) => void;
  onSetShelf: (shelf: "all" | "reading" | "completed" | "favourites") => void;
  onClearSubtheme: () => void;
  onClearSearch: () => void;
}

export function LibraryView({
  books,
  activeStream,
  activeSubtheme,
  activeShelf,
  readingIds,
  completedIds,
  favouriteIds,
  searchQuery,
  cachedBookIds: _cachedBookIds,
  onSearchChange,
  onOpenBook,
  onToggleReading,
  onToggleCompleted,
  onToggleFavourite,
  onSetShelf,
  onClearSubtheme,
  onClearSearch,
}: Props) {
  const [tierFilter, setTierFilter] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const readingSet = useMemo(() => new Set(readingIds), [readingIds]);
  const completedSet = useMemo(() => new Set(completedIds), [completedIds]);
  const favouriteSet = useMemo(() => new Set(favouriteIds), [favouriteIds]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books
      .filter((b) => {
        if (activeStream !== "all" && b.stream !== activeStream) return false;
        if (activeSubtheme && b.subtheme !== activeSubtheme) return false;
        if (activeShelf === "reading" && !readingSet.has(b.id)) return false;
        if (activeShelf === "completed" && !completedSet.has(b.id)) return false;
        if (activeShelf === "favourites" && !favouriteSet.has(b.id)) return false;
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
  }, [books, activeStream, activeSubtheme, activeShelf, readingSet, completedSet, favouriteSet, tierFilter, statusFilter, searchQuery]);

  const readyCount = useMemo(() => books.filter((b) => b.status === "verified").length, [books]);

  return (
    <div className="wide-measure">
      <div className="card">
        {/* Search Box Alongside Filters — Zero Hero Clutter */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 10 }}>
          <div className="inline-search-wrap">
            <Search
              size={15}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--muted)",
                pointerEvents: "none",
              }}
            />
            <input
              className="inline-search-input"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search books by title, author, ID (e.g. Y-22)..."
              aria-label="Search books"
            />
            {searchQuery && (
              <button
                className="inline-search-clear"
                onClick={onClearSearch}
                aria-label="Clear search"
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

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
            <option value="verified">Ready to Read ({readyCount})</option>
            <option value="pending">Queued</option>
          </select>

          <button
            className={`icon-btn ${activeShelf === "reading" ? "active" : ""}`}
            onClick={() => onSetShelf(activeShelf === "reading" ? "all" : "reading")}
            title="Filter by Currently Reading"
          >
            <BookmarkCheck size={14} /> Currently Reading
          </button>

          <button
            className={`icon-btn ${activeShelf === "completed" ? "active" : ""}`}
            onClick={() => onSetShelf(activeShelf === "completed" ? "all" : "completed")}
            title="Filter by Completed"
          >
            <CheckCircle2 size={14} /> Completed
          </button>

          <button
            className={`icon-btn ${activeShelf === "favourites" ? "active" : ""}`}
            onClick={() => onSetShelf(activeShelf === "favourites" ? "all" : "favourites")}
            title="Filter by Favourites"
          >
            <Heart size={14} /> Favourites
          </button>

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

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
          <span className="mono" style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
            {filtered.length} of {books.length} books ({readyCount} ready)
          </span>
          {activeSubtheme && (
            <button className="icon-btn active" onClick={onClearSubtheme} title="Clear sub-category">
              {activeSubtheme} <X size={13} />
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="card-alt" style={{ textAlign: "center", padding: "24px 16px", color: "var(--muted)" }}>
            {activeShelf === "reading"
              ? "No books in Currently Reading for this view. Click '+ Reading' on any book card to add it."
              : activeShelf === "completed"
                ? "No books in Completed yet. Click 'Mark Done' on any book card to move it here."
                : activeShelf === "favourites"
                  ? "No favourite books yet. Click the heart button on any book card to add it."
                  : "No matching books found."}
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid-2">
            {filtered.map((b) => {
              const isReady = b.status === "verified";
              const isReading = readingSet.has(b.id);
              const isCompleted = completedSet.has(b.id);
              const isFavourite = favouriteSet.has(b.id);
              const marker = getBookMarker(b.id);
              return (
                <div
                  key={b.id}
                  className={`card-alt ${isReady ? "book-card-clickable" : ""}`}
                  onClick={() => isReady && onOpenBook(b.id)}
                  role={isReady ? "button" : undefined}
                  tabIndex={isReady ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (isReady && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      onOpenBook(b.id);
                    }
                  }}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 8,
                    opacity: isReady ? 1 : 0.78,
                    cursor: isReady ? "pointer" : "default",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                      <span className={`badge stream-${b.stream}`}>{b.streamName}</span>
                      {marker && (
                        <span className="badge badge-ok">
                          <Bookmark size={12} /> Ch.{marker.chIndex + 1}/{b.targetChapters}
                        </span>
                      )}
                      {!isReady && <span className="badge">Queued</span>}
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
                      flexWrap: "wrap",
                      gap: 6,
                      borderTop: "1px solid var(--border)",
                      paddingTop: 8,
                      marginTop: 2,
                    }}
                  >
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <button
                        className={`icon-btn ${isReading ? "active" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleReading(b.id);
                        }}
                        title={isReading ? "Remove from Currently Reading" : "Add to Currently Reading"}
                      >
                        {isReading ? <BookmarkCheck size={14} /> : <BookmarkPlus size={14} />}
                        {isReading ? "Reading" : "+ Reading"}
                      </button>

                      <button
                        className={`icon-btn ${isCompleted ? "active" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleCompleted(b.id);
                        }}
                        title={isCompleted ? "Remove from Completed" : "Move to Completed"}
                      >
                        {isCompleted ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                        {isCompleted ? "Completed" : "Mark Done"}
                      </button>

                      <button
                        className={`icon-btn ${isFavourite ? "active" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavourite(b.id);
                        }}
                        title={isFavourite ? "Remove from Favourites" : "Add to Favourites"}
                        aria-label={isFavourite ? "Remove from Favourites" : "Add to Favourites"}
                      >
                        <Heart size={14} fill={isFavourite ? "currentColor" : "none"} />
                      </button>
                    </div>

                    {isReady ? (
                      <button
                        className="icon-btn active"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenBook(b.id);
                        }}
                      >
                        <BookOpen size={14} /> {marker ? `Resume Ch.${marker.chIndex + 1}` : "Read"}
                      </button>
                    ) : (
                      <span className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                        Queued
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
                    <tr
                      key={b.id}
                      className={isReady ? "book-row-clickable" : ""}
                      onClick={() => isReady && onOpenBook(b.id)}
                      style={{ cursor: isReady ? "pointer" : "default" }}
                    >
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
