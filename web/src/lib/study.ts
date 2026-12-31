import type { BookDetail } from "../types";

export type HighlightColor = "amber" | "green" | "blue";

export interface BookHighlight {
  id: string;
  chapterOrder: number;
  chapterHeadline: string;
  text: string;
  color: HighlightColor;
  createdAt: number;
}

export interface BookNote {
  id: string;
  chapterOrder: number;
  chapterHeadline: string;
  quote?: string;
  note: string;
  createdAt: number;
}

export interface BookStudyData {
  highlights: BookHighlight[];
  notes: BookNote[];
}

export interface DictResult {
  word: string;
  source: "book-glossary" | "dictionary-api" | "not-found";
  phonetic?: string;
  definitions: { partOfSpeech?: string; definition: string; example?: string }[];
}

const DICT_CACHE_KEY = "ge_dict_cache_v1";
const READING_STORAGE_KEY = "ge_currently_reading_v1";
const COMPLETED_STORAGE_KEY = "ge_completed_books_v1";
const FAVOURITES_STORAGE_KEY = "ge_favourite_books_v1";
const STUDY_DB_NAME = "getenlightened_study_v1";
const STUDY_STORE_NAME = "book_study";

let studyDbPromise: Promise<IDBDatabase | null> | null = null;

function openStudyDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!studyDbPromise) {
    studyDbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(STUDY_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STUDY_STORE_NAME)) {
            db.createObjectStore(STUDY_STORE_NAME, { keyPath: "bookId" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return studyDbPromise;
}

function loadBookIdList(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    }
  } catch {
    // ignore corrupt storage
  }
  return [];
}

async function saveBookIdList(storageKey: string, idbKey: string, ids: string[]): Promise<void> {
  try {
    localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // ignore quota
  }
  const db = await openStudyDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STUDY_STORE_NAME, "readwrite");
      tx.objectStore(STUDY_STORE_NAME).put({ bookId: idbKey, ids, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function loadBookIdListAsync(storageKey: string, idbKey: string): Promise<string[]> {
  const localIds = loadBookIdList(storageKey);
  const db = await openStudyDb();
  if (!db) return localIds;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STUDY_STORE_NAME, "readonly");
      const req = tx.objectStore(STUDY_STORE_NAME).get(idbKey);
      req.onsuccess = () => {
        const rec = req.result as { bookId: string; ids?: string[] } | undefined;
        if (rec?.ids && Array.isArray(rec.ids)) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(rec.ids));
          } catch {
            // ignore quota
          }
          resolve(rec.ids);
        } else {
          if (localIds.length > 0) void saveBookIdList(storageKey, idbKey, localIds);
          resolve(localIds);
        }
      };
      req.onerror = () => resolve(localIds);
    } catch {
      resolve(localIds);
    }
  });
}

export function loadCurrentlyReading(): string[] {
  return loadBookIdList(READING_STORAGE_KEY);
}

export function loadCurrentlyReadingAsync(): Promise<string[]> {
  return loadBookIdListAsync(READING_STORAGE_KEY, "__currently_reading__");
}

export function saveCurrentlyReading(ids: string[]): Promise<void> {
  return saveBookIdList(READING_STORAGE_KEY, "__currently_reading__", ids);
}

export function loadCompletedBooks(): string[] {
  return loadBookIdList(COMPLETED_STORAGE_KEY);
}

export function loadCompletedBooksAsync(): Promise<string[]> {
  return loadBookIdListAsync(COMPLETED_STORAGE_KEY, "__completed_books__");
}

export function saveCompletedBooks(ids: string[]): Promise<void> {
  return saveBookIdList(COMPLETED_STORAGE_KEY, "__completed_books__", ids);
}

export function loadFavouriteBooks(): string[] {
  return loadBookIdList(FAVOURITES_STORAGE_KEY);
}

export function loadFavouriteBooksAsync(): Promise<string[]> {
  return loadBookIdListAsync(FAVOURITES_STORAGE_KEY, "__favourite_books__");
}

export function saveFavouriteBooks(ids: string[]): Promise<void> {
  return saveBookIdList(FAVOURITES_STORAGE_KEY, "__favourite_books__", ids);
}

export function loadBookStudy(bookId: string): BookStudyData {
  try {
    const raw = localStorage.getItem(`ge_book_study_${bookId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as BookStudyData;
      return {
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      };
    }
  } catch {
    // ignore corrupt storage
  }
  return { highlights: [], notes: [] };
}

/**
 * Loads Highlights & Notes from dedicated IndexedDB (`getenlightened_study_v1`),
 * completely separate from `getenlightened_cache_v1` so GitHub book refreshes never erase user study data.
 */
export async function loadBookStudyAsync(bookId: string): Promise<BookStudyData> {
  const localData = loadBookStudy(bookId);
  const db = await openStudyDb();
  if (!db) return localData;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STUDY_STORE_NAME, "readonly");
      const req = tx.objectStore(STUDY_STORE_NAME).get(bookId);
      req.onsuccess = () => {
        const rec = req.result as { bookId: string; data: BookStudyData } | undefined;
        if (rec?.data) {
          const normalized: BookStudyData = {
            highlights: Array.isArray(rec.data.highlights) ? rec.data.highlights : [],
            notes: Array.isArray(rec.data.notes) ? rec.data.notes : [],
          };
          // Keep localStorage mirror in sync
          try {
            localStorage.setItem(`ge_book_study_${bookId}`, JSON.stringify(normalized));
          } catch {
            // ignore quota
          }
          resolve(normalized);
        } else {
          // Migrate any existing localStorage highlights/notes into IndexedDB
          if (localData.highlights.length > 0 || localData.notes.length > 0) {
            void saveBookStudy(bookId, localData);
          }
          resolve(localData);
        }
      };
      req.onerror = () => resolve(localData);
    } catch {
      resolve(localData);
    }
  });
}

export async function saveBookStudy(bookId: string, data: BookStudyData): Promise<void> {
  try {
    localStorage.setItem(`ge_book_study_${bookId}`, JSON.stringify(data));
  } catch {
    // ignore quota
  }
  const db = await openStudyDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STUDY_STORE_NAME, "readwrite");
      tx.objectStore(STUDY_STORE_NAME).put({ bookId, data, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function normalizeWord(raw: string): string {
  return raw
    .trim()
    .replace(/^[“"'(\[]+|[”"'),.!?;:\]]+$/g, "")
    .toLowerCase();
}

export async function lookupWordMeaning(rawInput: string, book?: BookDetail | null): Promise<DictResult> {
  const cleaned = normalizeWord(rawInput);
  if (!cleaned) {
    return { word: rawInput, source: "not-found", definitions: [] };
  }

  // 1. Instant match against book's classical/Sanskrit/Pali/Greek keyTerms across all chapters
  if (book) {
    const matches: { partOfSpeech?: string; definition: string }[] = [];
    for (const ch of book.blinks) {
      for (const kt of ch.keyTerms || []) {
        const termL = kt.term.toLowerCase();
        if (termL.includes(cleaned) || cleaned.includes(termL.split(/[/(]/)[0].trim())) {
          matches.push({
            partOfSpeech: `Book Term · Ch.${ch.order} (${kt.term})`,
            definition: kt.meaning,
          });
        }
      }
    }
    if (matches.length > 0) {
      return { word: rawInput.trim(), source: "book-glossary", definitions: matches.slice(0, 4) };
    }
  }

  // 2. Check cached English dictionary lookups
  let dictCache: Record<string, DictResult> = {};
  try {
    const rawCache = localStorage.getItem(DICT_CACHE_KEY);
    if (rawCache) dictCache = JSON.parse(rawCache) as Record<string, DictResult>;
    if (dictCache[cleaned]) return dictCache[cleaned];
  } catch {
    dictCache = {};
  }

  // 3. Query free Dictionary API (no key required, CORS-enabled)
  const firstWord = cleaned.split(/\s+/)[0];
  try {
    const resp = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(firstWord)}`);
    if (resp.ok) {
      const json = (await resp.json()) as Array<{
        word?: string;
        phonetic?: string;
        meanings?: Array<{
          partOfSpeech?: string;
          definitions?: Array<{ definition?: string; example?: string }>;
        }>;
      }>;
      const entry = json[0];
      const defs: { partOfSpeech?: string; definition: string; example?: string }[] = [];
      for (const m of entry?.meanings || []) {
        for (const d of (m.definitions || []).slice(0, 2)) {
          if (d.definition) {
            defs.push({
              partOfSpeech: m.partOfSpeech,
              definition: d.definition,
              example: d.example,
            });
          }
        }
      }
      if (defs.length > 0) {
        const result: DictResult = {
          word: entry.word || firstWord,
          phonetic: entry.phonetic,
          source: "dictionary-api",
          definitions: defs.slice(0, 5),
        };
        try {
          dictCache[cleaned] = result;
          localStorage.setItem(DICT_CACHE_KEY, JSON.stringify(dictCache));
        } catch {
          // ignore quota overflow
        }
        return result;
      }
    }
  } catch {
    // offline or API unreachable
  }

  return { word: firstWord, source: "not-found", definitions: [] };
}
