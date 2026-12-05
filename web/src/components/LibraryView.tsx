import { useMemo, useState } from "react";
import { BookOpen, CheckCircle2, Clock, Database, Grid3X3, List, Search } from "lucide-react";
import type { CatalogBook, StreamSlug } from "../types";

interface Props {
  books: CatalogBook[];
  activeStream: StreamSlug | "all";
  cachedBookIds: Set<string>;
  onOpenBook: (bookId: string) => void;
  onSelectStream: (stream: StreamSlug | "all") => void;
}

export function LibraryView({ books, activeStream, cachedBookIds, onOpenBook, onSelectStream }: Props) {
  const [query, setQuery] = useState("");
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
    const q = query.trim().toLowerCase();
    return books
      .filter((b) => {
        if (activeStream !== "all" && b.stream !== activeStream) return false;
        if (tierFilter && b.tier !== tierFilter) return false;
        if (statusFilter !== "all" && b.status !== statusFilter) return false;
        if (q) {
          const hay = `${b.id} ${b.title} ${b.author} ${b.subtheme} ${b.focus}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === "verified" && b.status !== "verified") return -1;
        if (b.status === "verified" && a.status !== "verified") return 1;
        return a.priorityRank - b.priorityRank;
      });
  }, [books, activeStream, tierFilter, statusFilter, query]);

  const streams: { slug: StreamSlug | "all"; label: string }[] = [
    { slug: "all", label: "All Streams" },
    { slug: "yoga", label: "Yoga" },
    { slug: "tantra", label: "Tantra" },
    { slug: "kashmir-shaivism", label: "Kashmir Shaivism" },
    { slug: "buddhism", label: "Buddhism" },
    { slug: "stoicism", label: "Stoicism" },
  ];

  return (
    <div className="wide-measure">
      <div className="card">
        <div className="badge">UNIFIED CONTEMPLATIVE CANON · GITHUB PAGES EDITION</div>
        <h1 style={{ margin: "8px 0 6px", fontSize: "1.65rem" }}>
          324-Work Liberation Library &amp; Cross-Stream Synthesis
        </h1>
        <p style={{ color: "var(--muted)", margin: "0 0 14px", fontSize: "0.94rem" }}>
          Yoga, Tantra, Kashmir Shaivism, Buddhism, and Stoicism organized for lay liberation. Opened books are
          stored in local browser cache for instant offline-capable reading and update automatically when GitHub
          publishes new content.
        </p>
        <div className="grid-4">
          <div className="card-alt">
            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
              VERIFIED BOOKS
            </div>
            <strong style={{ fontSize: "1.2rem" }}>
              {stats.verified} / {stats.total}
            </strong>
          </div>
          <div className="card-alt">
            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
              LOCAL CACHE
            </div>
            <strong style={{ fontSize: "1.2rem" }}>{stats.cached} Book(s)</strong>
          </div>
          <div className="card-alt">
            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
              VERIFIED PROSE
            </div>
            <strong style={{ fontSize: "1.2rem" }}>{stats.totalProse.toLocaleString()} ch</strong>
          </div>
          <div className="card-alt">
            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
              DEPTH STANDARD
            </div>
            <strong style={{ fontSize: "1.2rem" }}>≥30% / Chapter</strong>
          </div>
        </div>
      </div>

      <div className="card">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 12 }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search
              size={15}
              style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by title, author, ID (e.g. Y-22), or concept..."
              style={{
                width: "100%",
                padding: "8px 12px 8px 32px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--text)",
                fontSize: "0.88rem",
              }}
            />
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

        <div className="pill-tabs">
          {streams.map((s) => (
            <button
              key={s.slug}
              className={`icon-btn ${activeStream === s.slug ? "active" : ""}`}
              onClick={() => onSelectStream(s.slug)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="mono" style={{ fontSize: "0.76rem", color: "var(--muted)", marginBottom: 12 }}>
          Showing {filtered.length} of {books.length} works
        </div>

        {viewMode === "grid" ? (
          <div className="grid-2">
            {filtered.map((b) => {
              const isReady = b.status === "verified";
              const isCached = cachedBookIds.has(b.id);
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
                        <BookOpen size={14} /> Read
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
                  <th>Focus</th>
                  <th>Progress</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => {
                  const isReady = b.status === "verified";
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
                      <td style={{ fontSize: "0.82rem" }}>{b.focus}</td>
                      <td className="mono" style={{ fontSize: "0.76rem" }}>
                        {isReady ? `${b.contentChars.toLocaleString()} ch` : `Queued (${b.targetChapters} ch)`}
                      </td>
                      <td>
                        {isReady ? (
                          <button className="icon-btn active" onClick={() => onOpenBook(b.id)}>
                            Open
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
