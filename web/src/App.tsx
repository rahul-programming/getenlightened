import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import {
  BookMarked,
  Compass,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
} from "lucide-react";
import { CommandSearch } from "./components/CommandSearch";
import { LibraryView } from "./components/LibraryView";
import { ReaderSettingsModal } from "./components/ReaderSettingsModal";
import {
  clearAllCache,
  fetchVersionManifest,
  idbListKeys,
  loadCachedJson,
  syncChangedCachedBooks,
} from "./lib/cache";
import type {
  CatalogPayload,
  ProtocolsPayload,
  ReaderSettings,
  StrategyPayload,
  StreamSlug,
  VersionManifest,
} from "./types";

const BookReader = lazy(() => import("./components/BookReader").then((m) => ({ default: m.BookReader })));
const ProtocolsView = lazy(() =>
  import("./components/ProtocolsView").then((m) => ({ default: m.ProtocolsView }))
);
const StrategyAtlasView = lazy(() =>
  import("./components/StrategyAtlasView").then((m) => ({ default: m.StrategyAtlasView }))
);

type RouteState =
  | { view: "library"; stream: StreamSlug | "all" }
  | { view: "book"; bookId: string }
  | { view: "protocols" }
  | { view: "strategy" };

function parseHash(): RouteState {
  const h = window.location.hash.replace(/^#\/?/, "");
  if (h.startsWith("book/")) return { view: "book", bookId: h.slice(5).toUpperCase() };
  if (h.startsWith("stream/")) {
    const s = h.slice(7) as StreamSlug;
    return { view: "library", stream: s || "all" };
  }
  if (h === "protocols") return { view: "protocols" };
  if (h === "strategy") return { view: "strategy" };
  return { view: "library", stream: "all" };
}

function writeHash(route: RouteState): void {
  if (route.view === "book") window.location.hash = `#/book/${route.bookId}`;
  else if (route.view === "protocols") window.location.hash = "#/protocols";
  else if (route.view === "strategy") window.location.hash = "#/strategy";
  else if (route.stream !== "all") window.location.hash = `#/stream/${route.stream}`;
  else window.location.hash = "#/library";
}

const DEFAULT_SETTINGS: ReaderSettings = {
  theme: "paper",
  fontFamily: "serif",
  fontSize: 18,
  lineHeight: 1.72,
};

export function App() {
  const [route, setRoute] = useState<RouteState>(parseHash);
  const [version, setVersion] = useState<VersionManifest | null>(null);
  const [catalog, setCatalog] = useState<CatalogPayload | null>(null);
  const [protocols, setProtocols] = useState<ProtocolsPayload | null>(null);
  const [strategy, setStrategy] = useState<StrategyPayload | null>(null);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [toast, setToast] = useState("");
  const [settings, setSettings] = useState<ReaderSettings>(() => {
    try {
      const raw = localStorage.getItem("ge_reader_settings");
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", settings.theme);
    root.style.setProperty(
      "--reader-font",
      settings.fontFamily === "serif"
        ? '"Charter", "Iowan Old Style", "Georgia", serif'
        : '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif'
    );
    root.style.setProperty("--reader-size", `${settings.fontSize}px`);
    root.style.setProperty("--reader-lh", String(settings.lineHeight));
    localStorage.setItem("ge_reader_settings", JSON.stringify(settings));
  }, [settings]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  }, []);

  const refreshCachedIds = useCallback(async () => {
    const entries = await idbListKeys();
    setCachedIds(new Set(entries.filter((e) => e.key.startsWith("book:")).map((e) => e.key.slice(5))));
  }, []);

  const syncWithGithub = useCallback(
    async (manual = false) => {
      const remoteVer = await fetchVersionManifest();
      if (remoteVer) {
        setVersion((prev) => {
          if (prev && prev.buildVersion !== remoteVer.buildVersion) {
            showToast("Updated content synced from GitHub");
          } else if (manual) {
            showToast("Content is up to date with GitHub");
          }
          return remoteVer;
        });
      }

      const catRes = await loadCachedJson<CatalogPayload>(
        "catalog",
        "catalog.json",
        remoteVer?.files["catalog.json"]
      );
      setCatalog(catRes.data);

      const protRes = await loadCachedJson<ProtocolsPayload>(
        "protocols",
        "protocols.json",
        remoteVer?.files["protocols.json"]
      );
      setProtocols(protRes.data);

      const stratRes = await loadCachedJson<StrategyPayload>(
        "strategy",
        "strategy.json",
        remoteVer?.files["strategy.json"]
      );
      setStrategy(stratRes.data);

      if (remoteVer) {
        const updatedBooks = await syncChangedCachedBooks(remoteVer);
        if (updatedBooks.length > 0) {
          showToast(`Refreshed ${updatedBooks.length} updated book(s) from GitHub`);
        }
      }
      await refreshCachedIds();
    },
    [refreshCachedIds, showToast]
  );

  useEffect(() => {
    syncWithGithub(false);
    let lastFocusCheck = Date.now();
    const onFocus = () => {
      if (Date.now() - lastFocusCheck > 60_000) {
        lastFocusCheck = Date.now();
        syncWithGithub(false);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [syncWithGithub]);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash());
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setSettingsOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const navigate = (next: RouteState) => {
    setRoute(next);
    writeHash(next);
    setMobileNavOpen(false);
    if (next.view !== "book") setProgressPct(0);
  };

  const handleBookCached = useCallback(
    (bid: string) => {
      setCachedIds((prev) => new Set(prev).add(bid));
    },
    []
  );

  const books = catalog?.books || [];
  const activeBook = route.view === "book" ? books.find((b) => b.id === route.bookId) : undefined;

  const sidebarContent = (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div className="mono" style={{ fontSize: "0.7rem", color: "var(--muted)", padding: "4px 8px" }}>
        WORKSPACE
      </div>
      <button
        className={`nav-item ${route.view === "library" && route.stream === "all" ? "active" : ""}`}
        onClick={() => navigate({ view: "library", stream: "all" })}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <BookMarked size={15} /> All 324 Books
        </span>
        <span className="mono" style={{ fontSize: "0.75rem" }}>
          {catalog?.verifiedBooks ?? 0}
        </span>
      </button>
      <button
        className={`nav-item ${route.view === "strategy" ? "active" : ""}`}
        onClick={() => navigate({ view: "strategy" })}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Compass size={15} /> 12-SVG Strategy Atlas
        </span>
      </button>
      <button
        className={`nav-item ${route.view === "protocols" ? "active" : ""}`}
        onClick={() => navigate({ view: "protocols" })}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Shield size={15} /> Practice Protocols
        </span>
        <span className="mono" style={{ fontSize: "0.75rem" }}>
          {protocols?.protocols.length ?? 5}
        </span>
      </button>

      <div className="mono" style={{ fontSize: "0.7rem", color: "var(--muted)", padding: "12px 8px 4px" }}>
        TRADITION STREAMS
      </div>
      {(
        [
          ["yoga", "Yoga"],
          ["tantra", "Tantra"],
          ["kashmir-shaivism", "Kashmir Shaivism"],
          ["buddhism", "Buddhism"],
          ["stoicism", "Stoicism"],
        ] as [StreamSlug, string][]
      ).map(([slug, label]) => (
        <button
          key={slug}
          className={`nav-item ${route.view === "library" && route.stream === slug ? "active" : ""}`}
          onClick={() => navigate({ view: "library", stream: slug })}
        >
          <span>{label}</span>
          <span className="mono" style={{ fontSize: "0.74rem", color: "var(--muted)" }}>
            {books.filter((b) => b.stream === slug).length}
          </span>
        </button>
      ))}

      {books.some((b) => b.status === "verified") && (
        <>
          <div className="mono" style={{ fontSize: "0.7rem", color: "var(--muted)", padding: "12px 8px 4px" }}>
            READY TO READ
          </div>
          {books
            .filter((b) => b.status === "verified")
            .map((b) => (
              <button
                key={b.id}
                className={`nav-item ${route.view === "book" && route.bookId === b.id ? "active" : ""}`}
                onClick={() => navigate({ view: "book", bookId: b.id })}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <span className="mono" style={{ fontSize: "0.74rem", marginRight: 5 }}>
                    {b.id}
                  </span>
                  {b.title}
                </span>
              </button>
            ))}
        </>
      )}
    </div>
  );

  return (
    <div>
      {progressPct > 0 && <div className="top-progress" style={{ width: `${progressPct}%` }} />}

      <header className="app-header">
        <div className="header-group">
          <button
            className="icon-btn"
            onClick={() => {
              if (window.innerWidth <= 900) setMobileNavOpen(true);
              else setSidebarOpen((v) => !v);
            }}
            aria-label="Toggle navigation"
          >
            {window.innerWidth <= 900 ? (
              <Menu size={16} />
            ) : sidebarOpen ? (
              <PanelLeftClose size={16} />
            ) : (
              <PanelLeftOpen size={16} />
            )}
          </button>

          <button className="brand-btn" onClick={() => navigate({ view: "library", stream: "all" })}>
            <Sparkles size={17} color="var(--accent)" />
            <span>GetEnlightened</span>
          </button>
        </div>

        <div className="header-group">
          <button className="icon-btn" onClick={() => setSearchOpen(true)} title="Command Search (Cmd/Ctrl+K)">
            <Search size={14} />
            <span>Search</span>
            <span className="mono" style={{ fontSize: "0.7rem", color: "var(--muted)" }}>
              ⌘K
            </span>
          </button>
          <button className="icon-btn" onClick={() => syncWithGithub(true)} title="Check GitHub Updates">
            <RefreshCw size={14} />
          </button>
          <button className="icon-btn" onClick={() => setSettingsOpen(true)} title="Reader & Cache Settings">
            <Settings size={14} />
          </button>
        </div>
      </header>

      <div className="workspace">
        {sidebarOpen && <aside className="left-rail">{sidebarContent}</aside>}

        <main className="main-canvas">
          <Suspense fallback={<div className="card">Loading view...</div>}>
            {route.view === "library" && (
              <LibraryView
                books={books}
                activeStream={route.stream}
                cachedBookIds={cachedIds}
                onOpenBook={(bookId) => navigate({ view: "book", bookId })}
                onSelectStream={(stream) => navigate({ view: "library", stream })}
              />
            )}

            {route.view === "book" && activeBook && (
              <BookReader
                catalogBook={activeBook}
                remoteHash={version?.files[`books/${activeBook.id}.json`]}
                onBack={() => navigate({ view: "library", stream: "all" })}
                onBookCached={handleBookCached}
                onActiveChapterProgress={setProgressPct}
              />
            )}

            {route.view === "book" && !activeBook && catalog && (
              <div className="reader-measure">
                <div className="card">
                  <p>Book `{route.bookId}` not found or not yet synthesized.</p>
                  <button className="icon-btn" onClick={() => navigate({ view: "library", stream: "all" })}>
                    Return to Library
                  </button>
                </div>
              </div>
            )}

            {route.view === "protocols" && <ProtocolsView protocols={protocols?.protocols || []} />}
            {route.view === "strategy" && <StrategyAtlasView strategy={strategy} />}
          </Suspense>
        </main>
      </div>

      {mobileNavOpen && (
        <div className="drawer-backdrop" onClick={() => setMobileNavOpen(false)}>
          <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      <CommandSearch
        open={searchOpen}
        books={books}
        onClose={() => setSearchOpen(false)}
        onSelectBook={(bookId) => navigate({ view: "book", bookId })}
      />

      <ReaderSettingsModal
        open={settingsOpen}
        settings={settings}
        version={version}
        cachedCount={cachedIds.size}
        onUpdateSettings={setSettings}
        onCheckUpdates={() => syncWithGithub(true)}
        onClearCache={async () => {
          await clearAllCache();
          await refreshCachedIds();
          showToast("Local cache cleared");
          await syncWithGithub(false);
        }}
        onClose={() => setSettingsOpen(false)}
      />

      {toast && <div className="toast-pill">{toast}</div>}
    </div>
  );
}

export default App;
