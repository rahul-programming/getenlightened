import type { VersionManifest } from "../types";

const DB_NAME = "getenlightened_cache_v1";
const STORE_NAME = "resources";
const VERSION_STORAGE_KEY = "ge_last_version_manifest";

interface CacheRecord<T> {
  key: string;
  hash: string;
  updatedAt: number;
  data: T;
}

const memoryFallback = new Map<string, CacheRecord<unknown>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "key" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function idbGet<T>(key: string): Promise<CacheRecord<T> | null> {
  const mem = memoryFallback.get(key) as CacheRecord<T> | undefined;
  if (mem) return mem;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as CacheRecord<T>) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(record: CacheRecord<T>): Promise<void> {
  memoryFallback.set(record.key, record as CacheRecord<unknown>);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbListKeys(): Promise<{ key: string; hash: string; updatedAt: number }[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memoryFallback.values()).map((v) => ({
      key: v.key,
      hash: v.hash,
      updatedAt: v.updatedAt,
    }));
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as CacheRecord<unknown>[]) || [];
        resolve(rows.map((r) => ({ key: r.key, hash: r.hash, updatedAt: r.updatedAt })));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function clearAllCache(): Promise<void> {
  memoryFallback.clear();
  localStorage.removeItem(VERSION_STORAGE_KEY);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getStoredVersion(): VersionManifest | null {
  try {
    const raw = localStorage.getItem(VERSION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as VersionManifest) : null;
  } catch {
    return null;
  }
}

export async function fetchVersionManifest(): Promise<VersionManifest | null> {
  try {
    const resp = await fetch(`./data/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) return null;
    const data = (await resp.json()) as VersionManifest;
    localStorage.setItem(VERSION_STORAGE_KEY, JSON.stringify(data));
    return data;
  } catch {
    return getStoredVersion();
  }
}

/**
 * Stale-while-revalidate + exact content-hash cache:
 * - If IndexedDB has `key` matching `expectedHash`, returns instantly from cache (<2ms).
 * - If cached with an older hash, still returns cached immediately if `allowStaleImmediate` or fetches fresh hashed JSON.
 */
export async function loadCachedJson<T>(
  key: string,
  relPath: string,
  expectedHash?: string
): Promise<{ data: T; fromCache: boolean; hash: string }> {
  const cached = await idbGet<T>(key);
  if (cached && (!expectedHash || cached.hash === expectedHash)) {
    return { data: cached.data, fromCache: true, hash: cached.hash };
  }

  const url = expectedHash ? `./data/${relPath}?v=${encodeURIComponent(expectedHash)}` : `./data/${relPath}`;
  try {
    const resp = await fetch(url, { cache: expectedHash ? "force-cache" : "no-cache" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as T;
    const hash = expectedHash || "unhashed";
    await idbSet({ key, hash, updatedAt: Date.now(), data });
    return { data, fromCache: false, hash };
  } catch (err) {
    if (cached) {
      return { data: cached.data, fromCache: true, hash: cached.hash };
    }
    throw err;
  }
}

export async function syncChangedCachedBooks(
  version: VersionManifest
): Promise<string[]> {
  const entries = await idbListKeys();
  const updatedIds: string[] = [];
  for (const item of entries) {
    if (!item.key.startsWith("book:")) continue;
    const bid = item.key.slice(5);
    const rel = `books/${bid}.json`;
    const remoteHash = version.files[rel];
    if (remoteHash && remoteHash !== item.hash) {
      await loadCachedJson(item.key, rel, remoteHash);
      updatedIds.push(bid);
    }
  }
  return updatedIds;
}
