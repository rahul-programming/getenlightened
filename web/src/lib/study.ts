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

export function saveBookStudy(bookId: string, data: BookStudyData): void {
  localStorage.setItem(`ge_book_study_${bookId}`, JSON.stringify(data));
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
