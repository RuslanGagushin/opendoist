// src/store/cache.ts: the move from localStorage to IndexedDB and the delayed write.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearCache, openCache, readCache, saveCache } from '../../src/store/cache';
import { sleep } from './helpers';

/** Just the IndexedDB calls cache.ts makes. */
const kept = new Map<string, unknown>();
let puts = 0;
const request = (result: unknown) => {
  const r = { result, onsuccess: null as null | (() => void), onerror: null };
  queueMicrotask(() => r.onsuccess?.());
  return r;
};
const objectStore = {
  get: (k: string) => request(kept.get(k)),
  put: (v: unknown, k: string) => (puts++, kept.set(k, v), request(k)),
  delete: (k: string) => (kept.delete(k), request(undefined)),
};
const db = { transaction: () => ({ objectStore: () => objectStore }), createObjectStore() {} };

test('the copy moves to IndexedDB, is written once for changes in a row, and is cleared', async () => {
  Object.assign(globalThis, { indexedDB: { open: () => request(db) } });
  localStorage.setItem('ot.cache', '{"v":"old"}');
  await openCache();
  assert.equal(localStorage.getItem('ot.cache'), null);
  assert.deepEqual(kept.get('ot.cache'), { v: 'old' });
  assert.deepEqual(readCache(), { v: 'old' });

  puts = 0;
  saveCache(() => ({ v: 1 }));
  saveCache(() => ({ v: 2 }));
  assert.equal(puts, 0, 'not written at once');
  await sleep(400);
  assert.equal(puts, 1);
  assert.deepEqual(kept.get('ot.cache'), { v: 2 });

  // Hiding the page writes what is waiting without the delay.
  saveCache(() => ({ v: 3 }));
  window.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(kept.get('ot.cache'), { v: 3 });

  // A write still waiting when the user signs out must not bring the copy back.
  saveCache(() => ({ v: 4 }));
  await clearCache();
  await sleep(400);
  assert.equal(kept.has('ot.cache'), false);
});
