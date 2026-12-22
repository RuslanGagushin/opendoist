// Loaded before every contract test: just enough of a browser for the store, and the
// desktop app's own HTTP layer (electron/http.cjs) as window.otNative, so requests and the
// live channel go exactly the way they do in the Electron app. With OT_RUST, the Tauri app's.
import { createRequire } from 'node:module';

const http = process.env.OT_RUST ? await import('./rust-http.mjs') : createRequire(import.meta.url)('../../electron/http.cjs');

const data = new Map();
globalThis.localStorage = {
  getItem: (k) => (data.has(k) ? data.get(k) : null),
  setItem: (k, v) => data.set(k, String(v)),
  removeItem: (k) => data.delete(k),
};

const events = () => {
  const on = {};
  return {
    addEventListener: (t, f) => (on[t] ??= new Set()).add(f),
    removeEventListener: (t, f) => on[t]?.delete(f),
    dispatchEvent: (e) => (on[e.type]?.forEach((f) => f(e)), true),
  };
};

const listeners = new Set();
const closers = new Map();
Object.assign(globalThis, events(), {
  window: globalThis,
  innerWidth: 1200,
  location: { hash: '', href: 'http://localhost/' },
  history: { replaceState() {}, pushState() {} },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  document: {
    hidden: false,
    ...events(),
    documentElement: { dataset: {}, style: {}, classList: { toggle() {}, add() {}, remove() {} } },
    querySelector: () => null,
    querySelectorAll: () => [],
  },
  otNative: {
    platform: 'test',
    request: (env) => http.request(env),
    streamOpen: (id, env) => closers.set(id, http.stream(env, (m) => listeners.forEach((f) => f({ id, ...m })))),
    streamClose: (id) => (closers.get(id)?.(), closers.delete(id)),
    onStream: (f) => (listeners.add(f), () => listeners.delete(f)),
  },
});
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, language: 'en' }, configurable: true });
