import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookMarked, BookmarkCheck, CheckCircle2, ChevronDown, Compass, Heart, RefreshCw, Shield, Sparkles } from "lucide-react";
import { LibraryView } from "./components/LibraryView";
import {
  fetchVersionManifest,
  idbListKeys,
  loadCachedJson,
  syncChangedCachedBooks,
} from "./lib/cache";
import {
  loadCompletedBooks,
  loadCompletedBooksAsync,
  loadCurrentlyReading,
  loadCurrentlyReadingAsync,
  loadFavouriteBooks,
  loadFavouriteBooksAsync,
  saveCompletedBooks,
  saveCurrentlyReading,
  saveFavouriteBooks,
} from "./lib/study";
import type {
  CatalogPayload,
  ProtocolsPayload,
  ReaderSettings,
  ReaderTheme,
  StrategyPayload,
  StreamSlug,
  VersionManifest,
} from "./types";

const BookReader = lazy(() =>
  import("./components/BookReader").then((m) => ({ default: m.BookReader }))
);
const ProtocolsView = lazy(() =>
  import("./components/ProtocolsView").then((m) => ({ default: m.ProtocolsView }))
);
const StrategyAtlasView = lazy(() =>
  import("./components/StrategyAtlasView").then((m) => ({ default: m.StrategyAtlasView }))
);

type LibraryShelf = "all" | "reading" | "completed" | "favourites";

type RouteState =
  | { view: "library"; stream: StreamSlug | "all"; subtheme: string; shelf?: LibraryShelf }
  | { view: "book"; bookId: string }
  | { view: "protocols" }
  | { view: "strategy" };

const LAST_ROUTE_KEY = "ge_last_route";

function parseRouteString(rawHash: string): RouteState {
  const h = rawHash.replace(/^#\/?/, "");
  if (h.startsWith("book/")) {
    return { view: "book", bookId: h.slice(5).toUpperCase() };
  }
  if (h === "reading") {
    return { view: "library", stream: "all", subtheme: "", shelf: "reading" };
  }
  if (h === "completed") {
    return { view: "library", stream: "all", subtheme: "", shelf: "completed" };
  }
  if (h === "favourites") {
    return { view: "library", stream: "all", subtheme: "", shelf: "favourites" };
  }
  if (h.startsWith("stream/")) {
    const rest = h.slice(7);
    for (const shelf of ["reading", "completed", "favourites"] as const) {
      if (rest.endsWith(`/${shelf}`)) {
        const stream = (rest.slice(0, -(shelf.length + 1)) || "all") as StreamSlug | "all";
        return { view: "library", stream, subtheme: "", shelf };
      }
    }
    const [streamPart, subEncoded] = rest.split("/sub/");
    const stream = (streamPart || "all") as StreamSlug | "all";
    const subtheme = subEncoded ? decodeURIComponent(subEncoded) : "";
    return { view: "library", stream, subtheme, shelf: "all" };
  }
  if (h === "protocols") return { view: "protocols" };
  if (h === "strategy") return { view: "strategy" };
  return { view: "library", stream: "all", subtheme: "", shelf: "all" };
}

function getInitialRoute(): RouteState {
  if (window.location.hash && window.location.hash !== "#") {
    return parseRouteString(window.location.hash);
  }
  const saved = localStorage.getItem(LAST_ROUTE_KEY);
  if (saved) {
    window.location.hash = saved;
    return parseRouteString(saved);
  }
  return { view: "library", stream: "all", subtheme: "", shelf: "all" };
}

function routeToHash(route: RouteState): string {
  if (route.view === "book") return `#/book/${route.bookId}`;
  if (route.view === "protocols") return "#/protocols";
  if (route.view === "strategy") return "#/strategy";
  if (route.shelf && route.shelf !== "all") {
    return route.stream === "all" ? `#/${route.shelf}` : `#/stream/${route.stream}/${route.shelf}`;
  }
  if (route.stream !== "all") {
    return route.subtheme
      ? `#/stream/${route.stream}/sub/${encodeURIComponent(route.subtheme)}`
      : `#/stream/${route.stream}`;
  }
  return "#/library";
}

const DEFAULT_SETTINGS: ReaderSettings = {
  theme: "paper",
  fontFamily: "serif",
  fontSize: 16,
  lineHeight: 1.72,
};

const STREAM_LABELS: [StreamSlug, string][] = [
  ["yoga", "Yoga"],
  ["tantra", "Tantra"],
  ["kashmir-shaivism", "Kashmir Shaivism"],
  ["buddhism", "Buddhism"],
  ["stoicism", "Stoicism"],
];

export function App() {
  const [route, setRoute] = useState<RouteState>(getInitialRoute);
  const [version, setVersion] = useState<VersionManifest | null>(null);
  const [catalog, setCatalog] = useState<CatalogPayload | null>(null);
  const [protocols, setProtocols] = useState<ProtocolsPayload | null>(null);
  const [strategy, setStrategy] = useState<StrategyPayload | null>(null);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [readingIds, setReadingIds] = useState<string[]>(loadCurrentlyReading);
  const [completedIds, setCompletedIds] = useState<string[]>(loadCompletedBooks);
  const [favouriteIds, setFavouriteIds] = useState<string[]>(loadFavouriteBooks);
  const [openMenu, setOpenMenu] = useState<StreamSlug | null>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 12, top: 44 });
  const [searchQuery, setSearchQuery] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [toast, setToast] = useState("");
  const navBarRef = useRef<HTMLDivElement>(null);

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
    root.style.fontSize = `${settings.fontSize}px`;
    root.style.setProperty(
      "--reader-font",
      settings.fontFamily === "serif"
        ? '"Charter", "Iowan Old Style", "Georgia", serif'
        : '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif'
    );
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
    loadCurrentlyReadingAsync().then(setReadingIds);
    loadCompletedBooksAsync().then(setCompletedIds);
    loadFavouriteBooksAsync().then(setFavouriteIds);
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
    const onHashChange = () => {
      const next = parseRouteString(window.location.hash);
      setRoute(next);
      localStorage.setItem(LAST_ROUTE_KEY, routeToHash(next));
    };
    const onDocClick = (e: MouseEvent) => {
      if (navBarRef.current && !navBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    window.addEventListener("hashchange", onHashChange);
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const navigate = (next: RouteState) => {
    const hash = routeToHash(next);
    setRoute(next);
    window.location.hash = hash;
    localStorage.setItem(LAST_ROUTE_KEY, hash);
    setOpenMenu(null);
    if (next.view !== "book") setProgressPct(0);
  };

  const handleBookCached = useCallback((bid: string) => {
    setCachedIds((prev) => new Set(prev).add(bid));
  }, []);

  const toggleReading = useCallback((bid: string) => {
    setReadingIds((prev) => {
      const exists = prev.includes(bid);
      const next = exists ? prev.filter((x) => x !== bid) : [bid, ...prev];
      void saveCurrentlyReading(next);
      if (!exists) {
        setCompletedIds((cPrev) => {
          if (!cPrev.includes(bid)) return cPrev;
          const cNext = cPrev.filter((x) => x !== bid);
          void saveCompletedBooks(cNext);
          return cNext;
        });
      }
      return next;
    });
  }, []);

  const toggleCompleted = useCallback((bid: string) => {
    setCompletedIds((prev) => {
      const exists = prev.includes(bid);
      const next = exists ? prev.filter((x) => x !== bid) : [bid, ...prev];
      void saveCompletedBooks(next);
      if (!exists) {
        setReadingIds((rPrev) => {
          if (!rPrev.includes(bid)) return rPrev;
          const rNext = rPrev.filter((x) => x !== bid);
          void saveCurrentlyReading(rNext);
          return rNext;
        });
        showToast("Moved to Completed");
      }
      return next;
    });
  }, [showToast]);

  const toggleFavourite = useCallback((bid: string) => {
    setFavouriteIds((prev) => {
      const exists = prev.includes(bid);
      const next = exists ? prev.filter((x) => x !== bid) : [bid, ...prev];
      void saveFavouriteBooks(next);
      if (!exists) showToast("Added to Favourites");
      return next;
    });
  }, [showToast]);

  const books = catalog?.books || [];
  const validBookIds = useMemo(() => new Set(books.map((b) => b.id)), [books]);

  // Only count IDs that actually exist in the current catalog (never stale/removed IDs)
  const validReadingIds = useMemo(
    () => (catalog ? readingIds.filter((id) => validBookIds.has(id)) : []),
    [catalog, readingIds, validBookIds]
  );
  const validCompletedIds = useMemo(
    () => (catalog ? completedIds.filter((id) => validBookIds.has(id)) : []),
    [catalog, completedIds, validBookIds]
  );
  const validFavouriteIds = useMemo(
    () => (catalog ? favouriteIds.filter((id) => validBookIds.has(id)) : []),
    [catalog, favouriteIds, validBookIds]
  );

  const subthemesByStream = useMemo(() => {
    const map: Record<StreamSlug, { name: string; count: number }[]> = {
      yoga: [],
      tantra: [],
      "kashmir-shaivism": [],
      buddhism: [],
      stoicism: [],
    };
    const counts: Record<string, Map<string, number>> = {};
    for (const b of books) {
      if (!counts[b.stream]) counts[b.stream] = new Map();
      counts[b.stream].set(b.subtheme, (counts[b.stream].get(b.subtheme) || 0) + 1);
    }
    for (const [slug] of STREAM_LABELS) {
      const m = counts[slug];
      if (m) {
        map[slug] = Array.from(m.entries()).map(([name, count]) => ({ name, count }));
      }
    }
    return map;
  }, [books]);

  const activeBook = route.view === "book" ? books.find((b) => b.id === route.bookId) : undefined;

  return (
    <div>
      {progressPct > 0 && <div className="top-progress" style={{ width: `${progressPct}%` }} />}

      {/* Compact Single Top Bar: Brand + Main Menu + Sub-Menus + Visible Settings */}
      <header className="top-chrome" ref={navBarRef}>
        <nav className="top-nav-bar" aria-label="Main Menu">
          <button
            className="brand-btn"
            onClick={() => navigate({ view: "library", stream: "all", subtheme: "" })}
          >
            <Sparkles size={16} color="var(--accent)" />
            <span>GetEnlightened</span>
          </button>

          <button
            className={`menu-btn ${
              route.view === "library" && route.stream === "all" && (!route.shelf || route.shelf === "all")
                ? "active"
                : ""
            }`}
            onClick={() => navigate({ view: "library", stream: "all", subtheme: "", shelf: "all" })}
          >
            <BookMarked size={14} /> All Books
          </button>

          <button
            className={`menu-btn ${
              route.view === "library" && route.stream === "all" && route.shelf === "reading" ? "active" : ""
            }`}
            onClick={() => navigate({ view: "library", stream: "all", subtheme: "", shelf: "reading" })}
          >
            <BookmarkCheck size={14} /> Currently Reading ({validReadingIds.length})
          </button>

          <button
            className={`menu-btn ${
              route.view === "library" && route.stream === "all" && route.shelf === "completed" ? "active" : ""
            }`}
            onClick={() => navigate({ view: "library", stream: "all", subtheme: "", shelf: "completed" })}
          >
            <CheckCircle2 size={14} /> Completed ({validCompletedIds.length})
          </button>

          <button
            className={`menu-btn ${
              route.view === "library" && route.stream === "all" && route.shelf === "favourites" ? "active" : ""
            }`}
            onClick={() => navigate({ view: "library", stream: "all", subtheme: "", shelf: "favourites" })}
          >
            <Heart size={14} /> Favourites ({validFavouriteIds.length})
          </button>

          {STREAM_LABELS.map(([slug, label]) => {
            const isStreamActive = route.view === "library" && route.stream === slug;
            return (
              <button
                key={slug}
                className={`menu-btn ${isStreamActive ? "active" : ""}`}
                onClick={(e) => {
                  if (openMenu === slug) {
                    setOpenMenu(null);
                    return;
                  }
                  const btnRect = e.currentTarget.getBoundingClientRect();
                  const chromeRect = navBarRef.current?.getBoundingClientRect();
                  if (chromeRect) {
                    const relTop = btnRect.bottom - chromeRect.top + 4;
                    const relLeft = Math.min(
                      Math.max(btnRect.left - chromeRect.left, 8),
                      Math.max(8, chromeRect.width - 310)
                    );
                    setMenuPos({ left: relLeft, top: relTop });
                  }
                  setOpenMenu(slug);
                }}
                aria-expanded={openMenu === slug}
              >
                <span>{label}</span>
                <ChevronDown size={13} />
              </button>
            );
          })}

          <button
            className={`menu-btn ${route.view === "strategy" ? "active" : ""}`}
            onClick={() => navigate({ view: "strategy" })}
          >
            <Compass size={14} /> Game Plan
          </button>

          <button
            className={`menu-btn ${route.view === "protocols" ? "active" : ""}`}
            onClick={() => navigate({ view: "protocols" })}
          >
            <Shield size={14} /> Practice Protocols
          </button>
        </nav>

        <div className="settings-strip" aria-label="Reader & Site Settings">
          <div className="seg-group" role="group" aria-label="Theme">
            {(
              [
                ["paper", "Paper"],
                ["light", "Light"],
                ["dark", "Dark"],
              ] as [ReaderTheme, string][]
            ).map(([t, label]) => (
              <button
                key={t}
                className={`seg-btn ${settings.theme === t ? "active" : ""}`}
                onClick={() => setSettings({ ...settings, theme: t })}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="seg-group" role="group" aria-label="Font Family">
            <button
              className={`seg-btn ${settings.fontFamily === "serif" ? "active" : ""}`}
              onClick={() => setSettings({ ...settings, fontFamily: "serif" })}
            >
              Serif
            </button>
            <button
              className={`seg-btn ${settings.fontFamily === "sans" ? "active" : ""}`}
              onClick={() => setSettings({ ...settings, fontFamily: "sans" })}
            >
              Sans
            </button>
          </div>

          <div className="seg-group" role="group" aria-label="Font Size">
            <button
              className="seg-btn"
              onClick={() =>
                setSettings({ ...settings, fontSize: Math.max(13, settings.fontSize - 1) })
              }
              title="Decrease site font size"
            >
              A-
            </button>
            <span className="mono" style={{ fontSize: "0.72rem", padding: "0 4px", color: "var(--muted)" }}>
              {settings.fontSize}px
            </span>
            <button
              className="seg-btn"
              onClick={() =>
                setSettings({ ...settings, fontSize: Math.min(22, settings.fontSize + 1) })
              }
              title="Increase site font size"
            >
              A+
            </button>
          </div>

          <button
            className="icon-btn"
            onClick={() => syncWithGithub(true)}
            title={`Check GitHub Updates (${cachedIds.size} cached)`}
          >
            <RefreshCw size={13} />
            <span className="mono" style={{ fontSize: "0.72rem" }}>
              Sync
            </span>
          </button>
        </div>

        {/* Unclipped Sub-Menu Panel anchored directly below the clicked menu item */}
        {openMenu && (
          <div className="submenu-panel" style={{ left: `${menuPos.left}px`, top: `${menuPos.top}px` }}>
            {(() => {
              const label = STREAM_LABELS.find(([s]) => s === openMenu)?.[1] || openMenu;
              const isStreamActive = route.view === "library" && route.stream === openMenu;
              const subs = subthemesByStream[openMenu] || [];
              const streamCount = books.filter((b) => b.stream === openMenu).length;
              const streamReadingCount = books.filter(
                (b) => b.stream === openMenu && validReadingIds.includes(b.id)
              ).length;
              const streamCompletedCount = books.filter(
                (b) => b.stream === openMenu && validCompletedIds.includes(b.id)
              ).length;
              const streamFavouriteCount = books.filter(
                (b) => b.stream === openMenu && validFavouriteIds.includes(b.id)
              ).length;
              return (
                <>
                  <button
                    className={`submenu-item ${
                      isStreamActive && !route.subtheme && (!route.shelf || route.shelf === "all") ? "active" : ""
                    }`}
                    onClick={() =>
                      navigate({ view: "library", stream: openMenu, subtheme: "", shelf: "all" })
                    }
                  >
                    <span>All {label}</span>
                    <span className="mono" style={{ fontSize: "0.74rem", color: "var(--muted)" }}>
                      {streamCount}
                    </span>
                  </button>
                  <button
                    className={`submenu-item ${isStreamActive && route.shelf === "reading" ? "active" : ""}`}
                    onClick={() =>
                      navigate({ view: "library", stream: openMenu, subtheme: "", shelf: "reading" })
                    }
                  >
                    <span>Currently Reading</span>
                    <span className="mono" style={{ fontSize: "0.74rem", color: "var(--accent)" }}>
                      {streamReadingCount}
                    </span>
                  </button>
                  <button
                    className={`submenu-item ${isStreamActive && route.shelf === "completed" ? "active" : ""}`}
                    onClick={() =>
                      navigate({ view: "library", stream: openMenu, subtheme: "", shelf: "completed" })
                    }
                  >
                    <span>Completed</span>
                    <span className="mono" style={{ fontSize: "0.74rem", color: "var(--accent)" }}>
                      {streamCompletedCount}
                    </span>
                  </button>
                  <button
                    className={`submenu-item ${isStreamActive && route.shelf === "favourites" ? "active" : ""}`}
                    onClick={() =>
                      navigate({ view: "library", stream: openMenu, subtheme: "", shelf: "favourites" })
                    }
                  >
                    <span>Favourites</span>
                    <span className="mono" style={{ fontSize: "0.74rem", color: "var(--accent)" }}>
                      {streamFavouriteCount}
                    </span>
                  </button>
                  <div style={{ height: 1, background: "var(--border)", margin: "4px 0" }} />
                  {subs.map((sub) => (
                    <button
                      key={sub.name}
                      className={`submenu-item ${
                        isStreamActive && route.subtheme === sub.name ? "active" : ""
                      }`}
                      onClick={() =>
                        navigate({ view: "library", stream: openMenu, subtheme: sub.name })
                      }
                    >
                      <span>{sub.name}</span>
                      <span className="mono" style={{ fontSize: "0.74rem", color: "var(--muted)" }}>
                        {sub.count}
                      </span>
                    </button>
                  ))}
                </>
              );
            })()}
          </div>
        )}
      </header>

      <div className="workspace">
        <main className="main-canvas">
          <Suspense fallback={<div className="card">Loading view...</div>}>
            {route.view === "library" && (
              <LibraryView
                books={books}
                activeStream={route.stream}
                activeSubtheme={route.subtheme}
                activeShelf={route.shelf || "all"}
                readingIds={validReadingIds}
                completedIds={validCompletedIds}
                favouriteIds={validFavouriteIds}
                searchQuery={searchQuery}
                cachedBookIds={cachedIds}
                onSearchChange={setSearchQuery}
                onOpenBook={(bookId) => navigate({ view: "book", bookId })}
                onToggleReading={toggleReading}
                onToggleCompleted={toggleCompleted}
                onToggleFavourite={toggleFavourite}
                onSetShelf={(shelf) =>
                  navigate({
                    view: "library",
                    stream: route.stream,
                    subtheme: "",
                    shelf,
                  })
                }
                onClearSubtheme={() =>
                  navigate({ view: "library", stream: route.stream, subtheme: "", shelf: "all" })
                }
                onClearSearch={() => setSearchQuery("")}
              />
            )}

            {route.view === "book" && activeBook && (
              <BookReader
                catalogBook={activeBook}
                remoteHash={version?.files[`books/${activeBook.id}.json`]}
                inReadingList={validReadingIds.includes(activeBook.id)}
                inCompletedList={validCompletedIds.includes(activeBook.id)}
                inFavouriteList={validFavouriteIds.includes(activeBook.id)}
                onToggleReading={() => toggleReading(activeBook.id)}
                onToggleCompleted={() => toggleCompleted(activeBook.id)}
                onToggleFavourite={() => toggleFavourite(activeBook.id)}
                onBack={() => navigate({ view: "library", stream: "all", subtheme: "", shelf: "all" })}
                onBookCached={handleBookCached}
                onActiveChapterProgress={setProgressPct}
              />
            )}

            {route.view === "book" && !activeBook && catalog && (
              <div className="reader-measure">
                <div className="card">
                  <p>Book `{route.bookId}` not found or not yet synthesized.</p>
                  <button
                    className="icon-btn"
                    onClick={() => navigate({ view: "library", stream: "all", subtheme: "" })}
                  >
                    Return to All Books
                  </button>
                </div>
              </div>
            )}

            {route.view === "protocols" && (
              <ProtocolsView protocols={protocols?.protocols || []} />
            )}
            {route.view === "strategy" && <StrategyAtlasView strategy={strategy} />}
          </Suspense>
        </main>
      </div>

      {toast && <div className="toast-pill">{toast}</div>}
    </div>
  );
}

export default App;
