// The saved copy of the server's lists. It lives in IndexedDB, which has room for far more
// than localStorage and does not block the page while it writes; without IndexedDB (or when it
// will not open) it stays in localStorage, as in earlier versions.
//
// A write may be lost when the app is killed: the copy is then a little older, with the older
// sync cursor saved beside it, so the next pull brings the rest. Changes made here are safe in
// the outbox, which is saved at once and laid on top again at start.

const KEY = 'ot.cache';
const STORE = 'kv';
const OPEN_MS = 3_000;
const WRITE_MS = 250;

let db: IDBDatabase | null = null;
let initial: unknown = null;
let waiting: (() => unknown) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const done = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

function readLocal(): unknown {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

const store = () => db!.transaction(STORE, 'readwrite').objectStore(STORE);

/** Opens the saved copy and reads it into memory; call once, before the store is loaded. */
export async function openCache(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const request = indexedDB.open('opendoist', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    const opened = done(request);
    const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), OPEN_MS));
    db = await Promise.race([opened, late]);
    // A copy in localStorage is from an earlier version, or from a run without IndexedDB: it is the newer one.
    const old = readLocal();
    if (old) {
      initial = old;
      await done(store().put(old, KEY));
      localStorage.removeItem(KEY);
    } else initial = (await done(store().get(KEY))) ?? null;
    const flush = () => document.hidden && write();
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', write);
  } catch {
    db = null;
  }
}

/** The copy as it was at start. */
export function readCache<T>(): T | null {
  const v = db ? initial : readLocal();
  initial = null;
  return (v as T) ?? null;
}

function write() {
  if (timer) clearTimeout(timer);
  timer = null;
  const make = waiting;
  waiting = null;
  if (!make || !db) return;
  try {
    const v = make();
    if (v) store().put(v, KEY).onerror = (e) => e.preventDefault(); // no room: the older copy stays
  } catch {
    // the database was closed under us: the older copy stays
  }
}

/** Saves the copy `make` returns (null: nothing to save now). Changes in quick succession are written once. */
export function saveCache(make: () => unknown) {
  if (!db) {
    try {
      const v = make();
      if (v) localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      // no room: the older copy stays
    }
    return;
  }
  waiting = make;
  timer ??= setTimeout(write, WRITE_MS);
}

export async function clearCache(): Promise<void> {
  waiting = null;
  try {
    localStorage.removeItem(KEY);
    if (db) await done(store().delete(KEY));
  } catch {
    // nothing saved, or no storage at all
  }
}
