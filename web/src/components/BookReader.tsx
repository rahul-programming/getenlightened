import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookA,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Heart,
  Highlighter,
  Layers,
  ListTree,
  Maximize2,
  Minimize2,
  NotebookPen,
  PanelRightClose,
  PanelRightOpen,
  Trash2,
  X,
} from "lucide-react";
import { loadCachedJson } from "../lib/cache";
import {
  type BookHighlight,
  type BookNote,
  type BookStudyData,
  type DictResult,
  type HighlightColor,
  loadBookStudy,
  loadBookStudyAsync,
  lookupWordMeaning,
  saveBookStudy,
} from "../lib/study";
import type { BookDetail, CatalogBook, MindMapNode } from "../types";
import { ChartRenderer } from "./ChartRenderer";
import { DiagramRenderer } from "./DiagramRenderer";
import { RichProse } from "./RichProse";
import { TableRenderer } from "./TableRenderer";
import { getBookMarker } from "./LibraryView";

interface Props {
  catalogBook: CatalogBook;
  remoteHash?: string;
  inReadingList: boolean;
  inCompletedList: boolean;
  inFavouriteList: boolean;
  onToggleReading: () => void;
  onToggleCompleted: () => void;
  onToggleFavourite: () => void;
  onBack: () => void;
  onBookCached: (bookId: string) => void;
  onActiveChapterProgress: (pct: number) => void;
}

type ReaderTab = "chapters" | "overview" | "audit" | "mindmap" | "cards" | "notes";

function MindMapBranch({ node, depth = 0 }: { node: MindMapNode; depth?: number }) {
  return (
    <div
      style={{
        marginLeft: depth * 16,
        borderLeft: depth > 0 ? "2px solid var(--border)" : "none",
        paddingLeft: depth > 0 ? 12 : 0,
        marginBottom: 10,
      }}
    >
      <div style={{ fontWeight: depth === 0 ? 700 : 600, fontSize: depth === 0 ? "1.02rem" : "0.9rem" }}>
        {node.label}
      </div>
      {node.description && (
        <div style={{ fontSize: "0.84rem", color: "var(--muted)", marginTop: 2 }}>{node.description}</div>
      )}
      {node.children?.map((child, idx) => (
        <MindMapBranch key={idx} node={child} depth={depth + 1} />
      ))}
    </div>
  );
}

function renderParagraphWithHighlights(
  text: string,
  highlights: BookHighlight[],
  onRemoveHighlight: (id: string) => void
) {
  if (!highlights.length) return text;
  const active = highlights.filter((h) => h.text.length >= 2 && text.includes(h.text));
  if (!active.length) return text;

  // Apply non-overlapping highlights in order of appearance
  let segments: Array<{ text: string; hl?: BookHighlight }> = [{ text }];
  for (const hl of active) {
    const next: Array<{ text: string; hl?: BookHighlight }> = [];
    for (const seg of segments) {
      if (seg.hl) {
        next.push(seg);
        continue;
      }
      const idx = seg.text.indexOf(hl.text);
      if (idx === -1) {
        next.push(seg);
        continue;
      }
      if (idx > 0) next.push({ text: seg.text.slice(0, idx) });
      next.push({ text: hl.text, hl });
      if (idx + hl.text.length < seg.text.length) {
        next.push({ text: seg.text.slice(idx + hl.text.length) });
      }
    }
    segments = next;
  }

  return segments.map((seg, i) =>
    seg.hl ? (
      <mark
        key={`${seg.hl.id}-${i}`}
        className={`hl-${seg.hl.color}`}
        title="Click to remove highlight"
        onClick={() => {
          if (window.confirm("Remove this highlight?")) {
            onRemoveHighlight(seg.hl!.id);
          }
        }}
      >
        {seg.text}
      </mark>
    ) : (
      <Fragment key={i}>{seg.text}</Fragment>
    )
  );
}

export function BookReader({
  catalogBook,
  remoteHash,
  inReadingList,
  inCompletedList,
  inFavouriteList,
  onToggleReading,
  onToggleCompleted,
  onToggleFavourite,
  onBack,
  onBookCached,
  onActiveChapterProgress,
}: Props) {
  const initialMarker = getBookMarker(catalogBook.id);
  const [book, setBook] = useState<BookDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<ReaderTab>((initialMarker?.tab as ReaderTab) || "chapters");
  const [chIndex, setChIndex] = useState<number>(initialMarker?.chIndex || 0);
  const [cardFilter, setCardFilter] = useState<string>("all");
  const [cardIndex, setCardIndex] = useState<number>(0);
  const [cardsMode, setCardsMode] = useState<"deck" | "grid">("deck");
  const [mobileChaptersOpen, setMobileChaptersOpen] = useState(false);
  const [railMode, setRailMode] = useState<"toc" | "study">("toc");
  const [fullScreen, setFullScreen] = useState(false);
  const [tocHidden, setTocHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ge_toc_hidden") === "true";
    } catch {
      return false;
    }
  });

  const toggleTocHidden = () => {
    setTocHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("ge_toc_hidden", String(next));
      } catch {
        // ignore quota
      }
      return next;
    });
  };

  // Dictionary, Highlights, Notes state
  const [study, setStudy] = useState<BookStudyData>(() => loadBookStudy(catalogBook.id));
  const [selectedText, setSelectedText] = useState("");
  const [selPos, setSelPos] = useState<{ x: number; y: number } | null>(null);
  const [dictQuery, setDictQuery] = useState("");
  const [dictLoading, setDictLoading] = useState(false);
  const [dictResult, setDictResult] = useState<DictResult | null>(null);
  const [noteQuote, setNoteQuote] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [showNoteComposer, setShowNoteComposer] = useState(false);

  const restoredScrollRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!fullScreen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") {
        setFullScreen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.classList.toggle("ge-reader-fullscreen", fullScreen);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("ge-reader-fullscreen");
    };
  }, [fullScreen]);

  useEffect(() => {
    let active = true;
    const m = getBookMarker(catalogBook.id);
    setChIndex(m?.chIndex || 0);
    setTab((m?.tab as ReaderTab) || "chapters");
    setStudy(loadBookStudy(catalogBook.id));
    loadBookStudyAsync(catalogBook.id).then((persisted) => {
      if (active) setStudy(persisted);
    });
    setSelectedText("");
    setDictResult(null);
    setShowNoteComposer(false);
    setFullScreen(false);
    restoredScrollRef.current = false;
    return () => {
      active = false;
    };
  }, [catalogBook.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const targetHash = remoteHash || catalogBook.contentHash || undefined;
    loadCachedJson<BookDetail>(`book:${catalogBook.id}`, `books/${catalogBook.id}.json`, targetHash)
      .then((res) => {
        if (!active) return;
        setBook(res.data);
        setLoading(false);
        onBookCached(catalogBook.id);
      })
      .catch((err) => {
        if (!active) return;
        setError(String(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [catalogBook.id, catalogBook.contentHash, remoteHash, onBookCached]);

  const chapters = book?.blinks || [];
  const safeIdx = Math.min(chIndex, Math.max(0, chapters.length - 1));
  const activeChapter = chapters[safeIdx];

  const saveMarker = (nextIdx: number, nextTab: ReaderTab, nextScrollY: number) => {
    localStorage.setItem(
      `ge_book_marker_${catalogBook.id}`,
      JSON.stringify({
        chIndex: nextIdx,
        tab: nextTab,
        scrollY: Math.round(nextScrollY),
        updatedAt: Date.now(),
      })
    );
  };

  useEffect(() => {
    if (!chapters.length) return;
    onActiveChapterProgress(Math.round(((safeIdx + 1) / chapters.length) * 100));
    if (!restoredScrollRef.current) {
      restoredScrollRef.current = true;
      const savedScroll = getBookMarker(catalogBook.id)?.scrollY || 0;
      if (savedScroll > 40) {
        requestAnimationFrame(() => window.scrollTo({ top: savedScroll }));
      }
    }
    saveMarker(safeIdx, tab, window.scrollY);
  }, [safeIdx, tab, chapters.length, catalogBook.id, onActiveChapterProgress]);

  useEffect(() => {
    let timer: number | undefined;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        saveMarker(safeIdx, tab, window.scrollY);
      }, 250);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [safeIdx, tab, catalogBook.id]);

  const updateStudy = (next: BookStudyData) => {
    setStudy(next);
    void saveBookStudy(catalogBook.id, next);
  };

  const handleTextSelection = () => {
    const selection = window.getSelection();
    const sel = selection?.toString().trim() || "";
    if (sel.length >= 2 && sel.length <= 600 && selection && selection.rangeCount > 0) {
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        const cx = Math.min(Math.max(rect.left + rect.width / 2, 130), window.innerWidth - 130);
        const isMobile = window.innerWidth <= 900;
        const isTouchTabletLandscape =
          !isMobile &&
          (window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
        let y: number;
        if (isTouchTabletLandscape) {
          // Android/tablet horizontal view: position ~3 lines (~95px) above selection, clearing native Copy/Search bar
          y =
            rect.top >= 152
              ? rect.top - 140
              : Math.min(rect.bottom + 88, window.innerHeight - 64);
        } else if (isMobile) {
          // Keep clear of Chrome/Safari native Copy/Search popup (~55-65px above/below selection)
          y =
            rect.bottom + 135 < window.innerHeight
              ? rect.bottom + 74
              : Math.max(16, rect.top - 124);
        } else {
          y = rect.top > 72 ? rect.top - 56 : Math.min(rect.bottom + 12, window.innerHeight - 64);
        }
        setSelectedText(sel);
        setSelPos({ x: cx, y });
        return;
      }
    }
    if (!sel) {
      setSelectedText("");
      setSelPos(null);
    }
  };

  useEffect(() => {
    let t: number | undefined;
    const onSelChange = () => {
      if (tab !== "chapters") return;
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const s = window.getSelection();
        if (s && s.anchorNode && articleRef.current?.contains(s.anchorNode)) {
          handleTextSelection();
        }
      }, 90);
    };
    document.addEventListener("selectionchange", onSelChange);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("selectionchange", onSelChange);
    };
  }, [tab]);

  const runLookup = async (word: string) => {
    const q = word.trim();
    if (!q) return;
    setDictQuery(q);
    setDictLoading(true);
    setRailMode("study");
    const res = await lookupWordMeaning(q, book);
    setDictResult(res);
    setDictLoading(false);
  };

  const addHighlight = (color: HighlightColor) => {
    if (!selectedText || !activeChapter) return;
    const next: BookStudyData = {
      ...study,
      highlights: [
        {
          id: `hl-${Date.now()}`,
          chapterOrder: activeChapter.order,
          chapterHeadline: activeChapter.headline,
          text: selectedText,
          color,
          createdAt: Date.now(),
        },
        ...study.highlights,
      ],
    };
    updateStudy(next);
    setSelectedText("");
    window.getSelection()?.removeAllRanges();
  };

  const removeHighlight = (id: string) => {
    updateStudy({
      ...study,
      highlights: study.highlights.filter((h) => h.id !== id),
    });
  };

  const openNoteFromSelection = () => {
    setNoteQuote(selectedText);
    setShowNoteComposer(true);
    setSelectedText("");
    window.getSelection()?.removeAllRanges();
  };

  const saveNewNote = () => {
    if (!noteDraft.trim() || !activeChapter) return;
    const newNote: BookNote = {
      id: `note-${Date.now()}`,
      chapterOrder: activeChapter.order,
      chapterHeadline: activeChapter.headline,
      quote: noteQuote.trim() || undefined,
      note: noteDraft.trim(),
      createdAt: Date.now(),
    };
    updateStudy({
      ...study,
      notes: [newNote, ...study.notes],
    });
    setNoteDraft("");
    setNoteQuote("");
    setShowNoteComposer(false);
  };

  const removeNote = (id: string) => {
    updateStudy({
      ...study,
      notes: study.notes.filter((n) => n.id !== id),
    });
  };

  const filteredCards = useMemo(() => {
    const cards = book?.ideaCards || [];
    if (cardFilter === "all") return cards;
    return cards.filter((c) => c.type === cardFilter);
  }, [book, cardFilter]);

  const safeCardIdx = Math.min(cardIndex, Math.max(0, filteredCards.length - 1));
  const activeCard = filteredCards[safeCardIdx];

  // Desktop ArrowLeft / ArrowRight navigation between chapters or idea cards
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (tab === "chapters" && chapters.length) {
        if (e.key === "ArrowLeft" && safeIdx > 0) {
          e.preventDefault();
          jumpToChapter(safeIdx - 1);
        } else if (e.key === "ArrowRight" && safeIdx < chapters.length - 1) {
          e.preventDefault();
          jumpToChapter(safeIdx + 1);
        }
      } else if (tab === "cards" && cardsMode === "deck" && filteredCards.length) {
        if (e.key === "ArrowLeft" && safeCardIdx > 0) {
          e.preventDefault();
          setCardIndex(safeCardIdx - 1);
        } else if (e.key === "ArrowRight" && safeCardIdx < filteredCards.length - 1) {
          e.preventDefault();
          setCardIndex(safeCardIdx + 1);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tab, safeIdx, chapters.length, cardsMode, safeCardIdx, filteredCards.length]);

  const isNoSwipeTarget = (target: EventTarget | null): boolean => {
    let el = target as HTMLElement | null;
    while (el) {
      if (
        el.dataset?.noSwipe === "true" ||
        el.classList?.contains("table-wrap") ||
        el.tagName === "TABLE" ||
        el.tagName === "SVG"
      ) {
        return true;
      }
      if (el.scrollWidth > el.clientWidth + 4) {
        const ox = window.getComputedStyle(el).overflowX;
        if (ox === "auto" || ox === "scroll") return true;
      }
      el = el.parentElement;
    }
    return false;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isNoSwipeTarget(e.target)) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleCardTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || !filteredCards.length) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && safeCardIdx < filteredCards.length - 1) {
        setCardIndex(safeCardIdx + 1);
      } else if (dx > 0 && safeCardIdx > 0) {
        setCardIndex(safeCardIdx - 1);
      }
    }
  };

  const handleArticleTouchEnd = (e: React.TouchEvent) => {
    handleTextSelection();
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || tab !== "chapters") return;
    // Do not turn page if user just dragged to select text
    if ((window.getSelection()?.toString().trim() || "").length > 0) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0 && safeIdx < chapters.length - 1) {
        jumpToChapter(safeIdx + 1);
      } else if (dx > 0 && safeIdx > 0) {
        jumpToChapter(safeIdx - 1);
      }
    }
  };

  const jumpToChapter = (nextIdx: number) => {
    setChIndex(nextIdx);
    setTab("chapters");
    saveMarker(nextIdx, "chapters", 0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const chapterHighlights = useMemo(
    () =>
      activeChapter
        ? study.highlights.filter((h) => h.chapterOrder === activeChapter.order)
        : [],
    [study.highlights, activeChapter]
  );

  if (loading) {
    return (
      <div className="reader-measure">
        <div className="card">Loading {catalogBook.title}...</div>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="reader-measure">
        <div className="card">
          <p>Could not load book data ({error}).</p>
          <button className="icon-btn" onClick={onBack}>
            <ArrowLeft size={14} /> Back to All Books
          </button>
        </div>
      </div>
    );
  }

  const tabs: { id: ReaderTab; label: string }[] = [
    { id: "chapters", label: `Chapters (${chapters.length})` },
    { id: "overview", label: "Overview & Parallels" },
    { id: "audit", label: "Length Audit (≥30%)" },
    { id: "mindmap", label: "Mind Map" },
    { id: "cards", label: `Idea Cards (${book.ideaCards?.length || 0})` },
    { id: "notes", label: `Notes & Highlights (${study.notes.length + study.highlights.length})` },
  ];

  const dictionaryBox = (
    <div className="card-alt" style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.84rem", marginBottom: 6 }}>
        <BookA size={14} /> Dictionary
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <div style={{ position: "relative", flex: 1 }}>
          <input
            value={dictQuery}
            onChange={(e) => setDictQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runLookup(dictQuery)}
            placeholder="Word or Sanskrit term..."
            style={{
              width: "100%",
              padding: "6px 26px 6px 8px",
              borderRadius: 7,
              border: "1px solid var(--border)",
              background: "var(--bg)",
              color: "var(--text)",
              fontSize: "0.82rem",
            }}
          />
          {dictQuery && (
            <button
              className="inline-search-clear"
              onClick={() => {
                setDictQuery("");
                setDictResult(null);
              }}
              aria-label="Clear dictionary word"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <button className="icon-btn active" onClick={() => runLookup(dictQuery)}>
          Define
        </button>
      </div>

      {dictLoading && (
        <div style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 8 }}>Looking up...</div>
      )}

      {!dictLoading && dictResult && (
        <div style={{ marginTop: 10, fontSize: "0.82rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <strong>{dictResult.word}</strong>
            {dictResult.phonetic && (
              <span className="mono" style={{ fontSize: "0.74rem", color: "var(--muted)" }}>
                {dictResult.phonetic}
              </span>
            )}
          </div>
          {dictResult.definitions.length === 0 ? (
            <div style={{ color: "var(--muted)", marginTop: 4 }}>
              No definition found for &ldquo;{dictResult.word}&rdquo;.
            </div>
          ) : (
            <ul style={{ margin: "6px 0 0", paddingLeft: 16 }}>
              {dictResult.definitions.map((d, idx) => (
                <li key={idx} style={{ marginBottom: 5 }}>
                  {d.partOfSpeech && (
                    <em style={{ color: "var(--accent)", marginRight: 5 }}>{d.partOfSpeech}:</em>
                  )}
                  <span>{d.definition}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="book-layout">
        <div className="reader-measure">
          <div
            className="ge-hide-in-fs"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 10,
            }}
          >
            <button className="icon-btn" onClick={onBack}>
              <ArrowLeft size={14} /> All Books
            </button>
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <button
                className={`icon-btn ${inReadingList ? "active" : ""}`}
                onClick={onToggleReading}
                title={inReadingList ? "Remove from Currently Reading" : "Add to Currently Reading"}
              >
                {inReadingList ? <BookmarkCheck size={14} /> : <BookmarkPlus size={14} />}
                {inReadingList ? "Reading" : "+ Reading"}
              </button>
              <button
                className={`icon-btn ${inCompletedList ? "active" : ""}`}
                onClick={onToggleCompleted}
                title={inCompletedList ? "Remove from Completed" : "Move to Completed"}
              >
                {inCompletedList ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                {inCompletedList ? "Completed" : "Mark Done"}
              </button>
              <button
                className={`icon-btn ${inFavouriteList ? "active" : ""}`}
                onClick={onToggleFavourite}
                title={inFavouriteList ? "Remove from Favourites" : "Add to Favourites"}
                aria-label={inFavouriteList ? "Remove from Favourites" : "Add to Favourites"}
              >
                <Heart size={14} fill={inFavouriteList ? "currentColor" : "none"} />
                {inFavouriteList ? "Favourited" : "Favourite"}
              </button>
              <button
                className={`icon-btn ${tocHidden ? "active" : ""}`}
                onClick={toggleTocHidden}
                title={tocHidden ? "Show Table of Contents sidebar" : "Hide Table of Contents sidebar"}
              >
                {tocHidden ? <PanelRightOpen size={14} /> : <PanelRightClose size={14} />}
                {tocHidden ? "Show TOC" : "Hide TOC"}
              </button>
              <button
                className="icon-btn"
                onClick={() => setFullScreen(true)}
                title="View this tab in full screen (press Esc to exit)"
              >
                <Maximize2 size={14} /> Full Screen
              </button>
              <span className="badge">
                <Bookmark size={12} /> Ch.{safeIdx + 1}/{chapters.length}
              </span>
            </div>
          </div>

          <div className="card ge-hide-in-fs" style={{ padding: "12px 16px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 4 }}>
              <span className={`badge stream-${book.stream}`}>{book.streamName}</span>
            </div>
            <h1 style={{ margin: "2px 0", fontSize: "1.35rem" }}>{book.title}</h1>
            <div style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
              {book.author} · {book.subtheme}
            </div>
          </div>

          <div className="pill-tabs ge-hide-in-fs">
            {tabs.map((t) => (
              <button
                key={t.id}
                className={`icon-btn ${tab === t.id ? "active" : ""}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Floating Selection Popup near selected text */}
          {selectedText && selPos && tab === "chapters" && (
            <div
              className="selection-bar"
              style={{ left: `${selPos.x}px`, top: `${selPos.y}px` }}
              onMouseDown={(e) => e.preventDefault()}
            >
              <button
                className="icon-btn active desktop-only"
                onClick={() => runLookup(selectedText)}
              >
                <BookA size={14} /> Define
              </button>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                <Highlighter size={15} color="var(--muted)" />
                <button className="hl-dot amber" title="Highlight Amber" aria-label="Highlight Amber" onClick={() => addHighlight("amber")} />
                <button className="hl-dot green" title="Highlight Green" aria-label="Highlight Green" onClick={() => addHighlight("green")} />
                <button className="hl-dot blue" title="Highlight Blue" aria-label="Highlight Blue" onClick={() => addHighlight("blue")} />
              </div>
              <button className="icon-btn" onClick={openNoteFromSelection}>
                <NotebookPen size={14} /> Add to Notes
              </button>
              <button
                className="icon-btn"
                onClick={() => {
                  setSelectedText("");
                  setSelPos(null);
                }}
                aria-label="Dismiss selection"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Inline Dictionary Popup Card when triggered on mobile or desktop */}
          {dictResult && tab === "chapters" && (
            <div className="card" style={{ borderLeft: "4px solid var(--accent)", padding: "12px 16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <span className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)", marginRight: 8 }}>
                    DICTIONARY
                  </span>
                  <strong>{dictResult.word}</strong>
                  {dictResult.phonetic && (
                    <span className="mono" style={{ fontSize: "0.78rem", color: "var(--muted)", marginLeft: 8 }}>
                      {dictResult.phonetic}
                    </span>
                  )}
                </div>
                <button className="icon-btn" onClick={() => setDictResult(null)}>
                  <X size={13} />
                </button>
              </div>
              {dictResult.definitions.length === 0 ? (
                <p style={{ margin: "6px 0 0", fontSize: "0.86rem", color: "var(--muted)" }}>
                  No definition found for &ldquo;{dictResult.word}&rdquo;. Try selecting a single word.
                </p>
              ) : (
                <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: "0.86rem" }}>
                  {dictResult.definitions.map((d, i) => (
                    <li key={i} style={{ marginBottom: 4 }}>
                      {d.partOfSpeech && <em style={{ color: "var(--accent)", marginRight: 6 }}>{d.partOfSpeech}:</em>}
                      {d.definition}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Inline Add-to-Notes Composer */}
          {showNoteComposer && activeChapter && (
            <div className="card" style={{ borderLeft: "4px solid var(--ok)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <strong>Add Note · Ch.{activeChapter.order}</strong>
                <button className="icon-btn" onClick={() => setShowNoteComposer(false)}>
                  <X size={13} />
                </button>
              </div>
              {noteQuote && (
                <div className="card-alt" style={{ fontSize: "0.82rem", marginBottom: 8, fontStyle: "italic" }}>
                  &ldquo;{noteQuote}&rdquo;
                </div>
              )}
              <textarea
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write your reflection or note for this passage..."
                style={{
                  width: "100%",
                  padding: 10,
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--bg)",
                  color: "var(--text)",
                  fontSize: "0.88rem",
                  marginBottom: 8,
                }}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button className="icon-btn active" onClick={saveNewNote}>
                  Save Note
                </button>
                <button className="icon-btn" onClick={() => setShowNoteComposer(false)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {tab === "chapters" && activeChapter && (
            <article
              ref={articleRef}
              className="card"
              onMouseUp={handleTextSelection}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleArticleTouchEnd}
            >
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                <div className="mono" style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
                  CHAPTER {activeChapter.order} OF {chapters.length}
                  {activeChapter.sectionScope ? ` · ${activeChapter.sectionScope}` : ""}
                </div>
                <button
                  className="icon-btn"
                  onClick={() => {
                    setNoteQuote("");
                    setShowNoteComposer(true);
                  }}
                  title="Add note to this chapter"
                >
                  <NotebookPen size={13} /> Note
                </button>
              </div>

              <h2 style={{ margin: "4px 0 14px", fontSize: "1.35rem" }}>{activeChapter.headline}</h2>

              <RichProse
                content={activeChapter.content}
                highlights={chapterHighlights}
                onRemoveHighlight={removeHighlight}
                renderHighlights={renderParagraphWithHighlights}
              />

              {activeChapter.keyTerms && activeChapter.keyTerms.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <h3 style={{ fontSize: "1rem", marginBottom: 8 }}>Key Terms</h3>
                  <div className="grid-2">
                    {activeChapter.keyTerms.map((kt, idx) => (
                      <div key={idx} className="card-alt">
                        <strong className="mono" style={{ fontSize: "0.84rem" }}>
                          {kt.term}
                        </strong>
                        <div style={{ fontSize: "0.84rem", color: "var(--muted)", marginTop: 4 }}>{kt.meaning}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeChapter.crossStreamParallels && activeChapter.crossStreamParallels.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <h3 style={{ fontSize: "1rem", marginBottom: 8 }}>Cross-Stream Parallels &amp; Contrasts</h3>
                  {activeChapter.crossStreamParallels.map((pr, idx) => (
                    <div key={idx} className="card-alt" style={{ marginBottom: 8 }}>
                      <strong>
                        {pr.stream} · {pr.concept}:
                      </strong>{" "}
                      <span style={{ fontSize: "0.88rem" }}>{pr.relation}</span>
                    </div>
                  ))}
                </div>
              )}

              {activeChapter.keyTakeaway && (
                <div className="card-alt" style={{ marginTop: 18, borderLeft: "3px solid var(--accent)" }}>
                  <strong>Core Takeaway:</strong> <em>{activeChapter.keyTakeaway}</em>
                </div>
              )}

              {activeChapter.exercises && activeChapter.exercises.length > 0 && (
                <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 12 }}>
                  {activeChapter.exercises.map((ex, i) => (
                    <section
                      key={`ch-ex-${i}`}
                      className="card-alt"
                      style={{
                        borderLeft: "4px solid var(--ok)",
                        background: "var(--surface)",
                      }}
                    >
                      <div
                        className="mono"
                        style={{ fontSize: "0.72rem", color: "var(--ok)", fontWeight: 700, marginBottom: 4 }}
                      >
                        FULL TECHNIQUE / PRACTICE EXERCISE{activeChapter.exercises!.length > 1 ? ` ${i + 1}` : ""}
                      </div>
                      <h3 style={{ margin: "0 0 10px", fontSize: "1.02rem" }}>{ex.title}</h3>
                      <div style={{ fontSize: "0.95rem" }}>
                        <RichProse
                          content={ex.fullText}
                          highlights={[]}
                          onRemoveHighlight={() => {}}
                          renderHighlights={(text) => text}
                        />
                      </div>
                    </section>
                  ))}
                </div>
              )}

              <DiagramRenderer diagram={activeChapter.diagram} />

              {activeChapter.charts?.map((chart, i) => (
                <ChartRenderer key={`ch-chart-${i}`} chart={chart} />
              ))}

              {activeChapter.tables?.map((table, i) => (
                <TableRenderer key={`ch-table-${i}`} table={table} />
              ))}

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  marginTop: 22,
                  paddingTop: 14,
                  borderTop: "1px solid var(--border)",
                }}
              >
                <button
                  className="icon-btn"
                  disabled={safeIdx === 0}
                  onClick={() => jumpToChapter(Math.max(0, safeIdx - 1))}
                >
                  <ChevronLeft size={15} /> Previous Chapter
                </button>
                <span className="mono" style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                  {safeIdx + 1} / {chapters.length}
                </span>
                <button
                  className="icon-btn active"
                  disabled={safeIdx >= chapters.length - 1}
                  onClick={() => jumpToChapter(Math.min(chapters.length - 1, safeIdx + 1))}
                >
                  Next Chapter <ChevronRight size={15} />
                </button>
              </div>
            </article>
          )}

          {tab === "overview" && (
            <div className="card">
              <h2 style={{ marginTop: 0 }}>Master Textual Briefing</h2>

              {book.onePageSummary?.elevatorPitch && (
                <p>
                  <strong>Synopsis:</strong> {book.onePageSummary.elevatorPitch}
                </p>
              )}
              <p>
                <strong>Core Thesis:</strong> {book.onePageSummary?.coreThesis}
              </p>

              {book.neutralAwarenessFraming && (
                <div className="card-alt" style={{ marginBottom: 14, borderLeft: "3px solid var(--accent)" }}>
                  <strong>Neutral First-Person Awareness Framing:</strong> {book.neutralAwarenessFraming}
                </div>
              )}

              {(book.webVerificationSummary || (book.verifiedUrls && book.verifiedUrls.length > 0)) && (
                <div className="card-alt" style={{ marginBottom: 16, fontSize: "0.84rem" }}>
                  <strong>Source &amp; Verification Audit:</strong>{" "}
                  {book.webVerificationSummary || book.sourceNote}
                  {book.verifiedUrls && book.verifiedUrls.length > 0 && (
                    <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                      {book.verifiedUrls.map((u) => (
                        <li key={u}>
                          <a href={u} target="_blank" rel="noopener noreferrer">
                            {u}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="reader-prose">
                {String(book.onePageSummary?.executiveSummary || "")
                  .split("\n\n")
                  .filter((p) => p.trim())
                  .map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
              </div>

              {book.onePageSummary?.keyPillars && book.onePageSummary.keyPillars.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <h3>Foundational Pillars</h3>
                  <div className="grid-2">
                    {book.onePageSummary.keyPillars.map((p, idx) => (
                      <div key={idx} className="card-alt">
                        <strong>{p.title}</strong>
                        <p style={{ margin: "6px 0 0", fontSize: "0.86rem", color: "var(--muted)" }}>
                          {p.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(book.onePageSummary?.frameworkName ||
                book.onePageSummary?.frameworkSummary ||
                (book.onePageSummary?.frameworkSteps && book.onePageSummary.frameworkSteps.length > 0)) && (
                <div style={{ marginTop: 22 }}>
                  <h3>Internal Structure ({book.onePageSummary?.frameworkName || "Architecture"})</h3>
                  {book.onePageSummary?.frameworkSummary && (
                    <p style={{ fontSize: "0.92rem" }}>{book.onePageSummary.frameworkSummary}</p>
                  )}
                  {book.onePageSummary?.frameworkSteps && book.onePageSummary.frameworkSteps.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {book.onePageSummary.frameworkSteps.map((st, idx) => (
                        <div
                          key={idx}
                          className="card-alt"
                          style={{ borderLeft: "3px solid var(--accent)" }}
                        >
                          <strong>
                            Stage {st.step}: {st.name}
                          </strong>
                          <p style={{ margin: "4px 0 0", fontSize: "0.86rem" }}>{st.summary}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {book.crossStreamSynthesis && (
                <div style={{ marginTop: 22 }}>
                  <h3>Cross-Stream Synthesis Matrix</h3>
                  <div className="grid-2">
                    {Object.entries(book.crossStreamSynthesis).map(([k, v]) => (
                      <div key={k} className="card-alt">
                        <strong style={{ textTransform: "capitalize" }}>
                          {k.replace("kashmirShaivism", "Kashmir Shaivism")}
                        </strong>
                        <p style={{ fontSize: "0.85rem", margin: "4px 0 0" }}>{v}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {book.onePageSummary?.readingRoadmap && book.onePageSummary.readingRoadmap.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <h3>Reading Roadmap</h3>
                  <div className="grid-2">
                    {book.onePageSummary.readingRoadmap.map((rm, idx) => (
                      <div key={idx} className="card-alt">
                        <strong>{rm.goalOrAudience}</strong>
                        <div className="mono" style={{ fontSize: "0.76rem", color: "var(--accent)", marginTop: 3 }}>
                          {rm.recommendedChapters}
                        </div>
                        <p style={{ fontSize: "0.84rem", color: "var(--muted)", margin: "6px 0 0" }}>
                          {rm.rationale}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {((book.onePageSummary?.strengths && book.onePageSummary.strengths.length > 0) ||
                (book.onePageSummary?.internalTensionsAndDebates &&
                  book.onePageSummary.internalTensionsAndDebates.length > 0)) && (
                <div className="grid-2" style={{ marginTop: 22 }}>
                  {book.onePageSummary?.strengths && book.onePageSummary.strengths.length > 0 && (
                    <div className="card-alt">
                      <strong>Textual &amp; Commentarial Strengths</strong>
                      <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: "0.85rem" }}>
                        {book.onePageSummary.strengths.map((s, i) => (
                          <li key={i} style={{ marginBottom: 4 }}>
                            {typeof s === "string" ? (
                              s
                            ) : (
                              <>
                                <strong>{s.title || s.name}:</strong> {s.description || s.summary}
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(book.onePageSummary?.internalTensionsAndDebates ||
                    book.onePageSummary?.blindSpotsAndCounterarguments) && (
                    <div className="card-alt">
                      <strong>Internal Debates &amp; Philosophical Tensions</strong>
                      <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: "0.85rem" }}>
                        {(
                          book.onePageSummary.internalTensionsAndDebates ||
                          book.onePageSummary.blindSpotsAndCounterarguments ||
                          []
                        ).map((d, i) => (
                          <li key={i} style={{ marginBottom: 4 }}>
                            {typeof d === "string" ? (
                              d
                            ) : (
                              <>
                                <strong>{d.title || d.name}:</strong> {d.description || d.summary}
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {book.textualAnalogies && book.textualAnalogies.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <h3>Authentic Analogies from the Text</h3>
                  <div className="grid-2">
                    {book.textualAnalogies.map((an, idx) => (
                      <div key={idx} className="card-alt">
                        <strong>{an.title}</strong>
                        <p style={{ margin: "6px 0 0", fontSize: "0.85rem", color: "var(--muted)" }}>
                          {an.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "audit" && (
            <div className="card">
              <h2 style={{ marginTop: 0 }}>Per-Chapter Length Audit (≥30% Target)</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Ch</th>
                      <th>Title &amp; Scope</th>
                      <th>Orig Chars</th>
                      <th>30% Floor</th>
                      <th>Prose Chars</th>
                      <th>Ratio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chapters.map((c, idx) => (
                      <tr key={c.id}>
                        <td className="mono">Ch.{c.order}</td>
                        <td>
                          <button
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              color: "var(--accent)",
                              cursor: "pointer",
                              textAlign: "left",
                              fontWeight: 600,
                            }}
                            onClick={() => jumpToChapter(idx)}
                          >
                            {c.headline}
                          </button>
                          <div style={{ fontSize: "0.76rem", color: "var(--muted)" }}>{c.sectionScope}</div>
                        </td>
                        <td className="mono">{(c.origChars || 0).toLocaleString()}</td>
                        <td className="mono">{(c.minTargetChars || 0).toLocaleString()}</td>
                        <td className="mono">
                          <strong>{(c.generatedContentChars || c.content.length).toLocaleString()}</strong>
                        </td>
                        <td className="mono">
                          <span className="badge badge-ok">{c.pctOfOriginal || 30}%</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "mindmap" && book.mindMap && (
            <div className="card">
              <h2 style={{ marginTop: 0 }}>Concept Mind Map</h2>
              <MindMapBranch node={book.mindMap} />
            </div>
          )}

          {tab === "cards" && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                <h2 style={{ margin: 0 }}>Atomic Idea Cards ({filteredCards.length})</h2>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className={`icon-btn ${cardsMode === "deck" ? "active" : ""}`}
                    onClick={() => setCardsMode("deck")}
                  >
                    Swipe Deck
                  </button>
                  <button
                    className={`icon-btn ${cardsMode === "grid" ? "active" : ""}`}
                    onClick={() => setCardsMode("grid")}
                  >
                    All Grid
                  </button>
                </div>
              </div>

              <div className="pill-tabs">
                {["all", "mental-model", "concept", "commentary-debate", "cross-stream"].map((f) => (
                  <button
                    key={f}
                    className={`icon-btn ${cardFilter === f ? "active" : ""}`}
                    onClick={() => {
                      setCardFilter(f);
                      setCardIndex(0);
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>

              {cardsMode === "deck" && activeCard ? (
                <div
                  className="card-alt"
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleCardTouchEnd}
                  style={{ minHeight: 200, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}
                >
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                      <span className="badge">{activeCard.type}</span>
                      <span className="mono" style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
                        Card {safeCardIdx + 1} / {filteredCards.length}
                      </span>
                    </div>
                    <h3 style={{ margin: "4px 0 8px" }}>{activeCard.title}</h3>
                    <div className="reader-prose" style={{ fontSize: "1rem" }}>
                      {activeCard.content}
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--border)", paddingTop: 10 }}>
                    <button
                      className="icon-btn"
                      disabled={safeCardIdx === 0}
                      onClick={() => setCardIndex(Math.max(0, safeCardIdx - 1))}
                    >
                      <ChevronLeft size={15} /> Prev Idea
                    </button>
                    <span className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                      Swipe or use ← →
                    </span>
                    <button
                      className="icon-btn active"
                      disabled={safeCardIdx >= filteredCards.length - 1}
                      onClick={() => setCardIndex(Math.min(filteredCards.length - 1, safeCardIdx + 1))}
                    >
                      Next Idea <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid-2">
                  {filteredCards.map((c) => (
                    <div key={c.id} className="card-alt">
                      <div className="badge" style={{ marginBottom: 6 }}>
                        {c.type}
                      </div>
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>{c.title}</div>
                      <div style={{ fontSize: "0.86rem", color: "var(--text)" }}>{c.content}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "notes" && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Book Notes &amp; Highlights</h2>
                <button
                  className="icon-btn active"
                  onClick={() => {
                    setNoteQuote("");
                    setShowNoteComposer(true);
                  }}
                >
                  <NotebookPen size={14} /> New Note (Ch.{safeIdx + 1})
                </button>
              </div>

              {dictionaryBox}

              <h3>Notes ({study.notes.length})</h3>
              {study.notes.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: "0.88rem" }}>
                  No notes yet. Select any passage while reading or click &ldquo;New Note&rdquo; to add one.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
                  {study.notes.map((n) => (
                    <div key={n.id} className="card-alt" style={{ borderLeft: "3px solid var(--ok)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <button
                          style={{ background: "none", border: "none", padding: 0, color: "var(--accent)", cursor: "pointer", fontWeight: 700, fontSize: "0.84rem" }}
                          onClick={() => jumpToChapter(Math.max(0, n.chapterOrder - 1))}
                        >
                          Ch.{n.chapterOrder}: {n.chapterHeadline}
                        </button>
                        <button className="icon-btn" onClick={() => removeNote(n.id)} title="Delete note">
                          <Trash2 size={13} />
                        </button>
                      </div>
                      {n.quote && (
                        <div style={{ fontSize: "0.82rem", color: "var(--muted)", fontStyle: "italic", margin: "6px 0" }}>
                          &ldquo;{n.quote}&rdquo;
                        </div>
                      )}
                      <div style={{ fontSize: "0.9rem", marginTop: 4 }}>{n.note}</div>
                    </div>
                  ))}
                </div>
              )}

              <h3>Highlights ({study.highlights.length})</h3>
              {study.highlights.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: "0.88rem" }}>
                  No highlights yet. Select text inside any chapter and pick Amber, Green, or Blue.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {study.highlights.map((h) => (
                    <div key={h.id} className="card-alt" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                      <div>
                        <button
                          style={{ background: "none", border: "none", padding: 0, color: "var(--accent)", cursor: "pointer", fontWeight: 600, fontSize: "0.82rem" }}
                          onClick={() => jumpToChapter(Math.max(0, h.chapterOrder - 1))}
                        >
                          Ch.{h.chapterOrder}: {h.chapterHeadline}
                        </button>
                        <div style={{ marginTop: 4, fontSize: "0.88rem" }}>
                          <mark className={`hl-${h.color}`}>{h.text}</mark>
                        </div>
                      </div>
                      <button className="icon-btn" onClick={() => removeHighlight(h.id)} title="Remove highlight">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Context Rail: Chapters TOC + Dictionary/Notes toggle */}
        {!tocHidden && (
        <aside className="right-rail" aria-label="Chapter Table of Contents and Study Tools">
          <div className="pill-tabs" style={{ marginBottom: 10 }}>
            <button
              className={`icon-btn ${railMode === "toc" ? "active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => setRailMode("toc")}
            >
              <ListTree size={14} /> Chapters ({chapters.length})
            </button>
            <button
              className={`icon-btn ${railMode === "study" ? "active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => setRailMode("study")}
            >
              <BookA size={14} /> Study ({study.notes.length + study.highlights.length})
            </button>
          </div>

          {railMode === "toc" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {chapters.map((c, idx) => (
                <button
                  key={c.id}
                  className={`nav-item ${idx === safeIdx && tab === "chapters" ? "active" : ""}`}
                  onClick={() => jumpToChapter(idx)}
                >
                  <span style={{ lineHeight: 1.35, textAlign: "left", whiteSpace: "normal" }}>
                    <span className="mono" style={{ fontSize: "0.75rem", marginRight: 6 }}>
                      {c.order}.
                    </span>
                    {c.headline}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div>
              {dictionaryBox}
              <button
                className="icon-btn active"
                style={{ width: "100%", marginBottom: 10 }}
                onClick={() => setTab("notes")}
              >
                <NotebookPen size={14} /> Open Full Notebook ({study.notes.length} notes · {study.highlights.length} hl)
              </button>
            </div>
          )}
        </aside>
        )}
      </div>

      {/* Mobile & Full-Screen Thumb-Zone Bottom Bar */}
      {tab === "chapters" && (
        <div className="mobile-bottom-bar">
          <button
            className="icon-btn"
            disabled={safeIdx === 0}
            onClick={() => jumpToChapter(Math.max(0, safeIdx - 1))}
          >
            <ChevronLeft size={15} />
          </button>
          <button className="icon-btn active" onClick={() => setMobileChaptersOpen(true)}>
            <Layers size={14} /> Ch {safeIdx + 1}/{chapters.length}
          </button>
          {fullScreen ? (
            <button className="icon-btn" onClick={() => setFullScreen(false)} title="Exit Full Screen (Esc)">
              <Minimize2 size={14} />
            </button>
          ) : (
            <button className="icon-btn" onClick={() => setTab("notes")} title="Dictionary & Notes">
              <NotebookPen size={14} />
            </button>
          )}
          <button
            className="icon-btn"
            disabled={safeIdx >= chapters.length - 1}
            onClick={() => jumpToChapter(Math.min(chapters.length - 1, safeIdx + 1))}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {tab === "cards" && cardsMode === "deck" && filteredCards.length > 0 && (
        <div className="mobile-bottom-bar">
          <button
            className="icon-btn"
            disabled={safeCardIdx === 0}
            onClick={() => setCardIndex(Math.max(0, safeCardIdx - 1))}
          >
            <ChevronLeft size={15} />
          </button>
          <span className="mono" style={{ fontSize: "0.8rem", padding: "0 6px" }}>
            Idea {safeCardIdx + 1}/{filteredCards.length}
          </span>
          {fullScreen && (
            <button className="icon-btn" onClick={() => setFullScreen(false)} title="Exit Full Screen (Esc)">
              <Minimize2 size={14} />
            </button>
          )}
          <button
            className="icon-btn"
            disabled={safeCardIdx >= filteredCards.length - 1}
            onClick={() => setCardIndex(Math.min(filteredCards.length - 1, safeCardIdx + 1))}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {fullScreen && tab !== "chapters" && !(tab === "cards" && cardsMode === "deck" && filteredCards.length > 0) && (
        <div className="mobile-bottom-bar">
          <button className="icon-btn active" onClick={() => setFullScreen(false)} title="Exit Full Screen (Esc)">
            <Minimize2 size={14} /> Exit Full Screen
          </button>
        </div>
      )}

      {mobileChaptersOpen && (
        <div className="drawer-backdrop" onClick={() => setMobileChaptersOpen(false)}>
          <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Jump to Chapter</h3>
            {chapters.map((c, idx) => (
              <button
                key={c.id}
                className={`nav-item ${idx === safeIdx ? "active" : ""}`}
                onClick={() => {
                  jumpToChapter(idx);
                  setMobileChaptersOpen(false);
                }}
              >
                <span>
                  {c.order}. {c.headline}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
