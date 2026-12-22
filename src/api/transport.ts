// One HTTP function for every platform.
//  - Electron (Windows, macOS): the main process makes the request (no CORS, no Origin header).
//  - Tauri (Windows, macOS; src-tauri): the Rust side does the same.
//  - Android (Capacitor): the native HTTP plugin makes the request.
//  - Browser in development: the Vite dev server relays the request (see vite.config.ts).
//  - Browser in production: plain fetch; the server must list this origin in OPENTODO_CORS_ORIGINS.
import { Capacitor, CapacitorHttp } from '@capacitor/core';

export interface RawRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

export interface RawResponse {
  status: number;
  headers: Record<string, string>; // lower-case names; set-cookie joined with \n
  body: string;
}

/** Where the desktop app stands with an update from the GitHub releases. */
export type UpdateStatus = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'current' | 'error' | 'unsupported';
export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  version: string | null;
  percent: number;
  error: string | null;
}

declare global {
  interface Window {
    otNative?: {
      platform: string;
      request(env: RawRequest): Promise<RawResponse>;
      /** The session kept with the system's own encryption: null when there is none; saving answers false where that is not available. */
      loadSession?(): string | null;
      saveSession?(value: string | null): boolean;
      setReminders?(items: { id: string; taskId: string; title: string; fireAt: number; occurrence?: string }[], active: string[]): void;
      onNotifyAction?(cb: (a: { action: 'open' | 'done'; taskId: string; occurrence?: string }) => void): () => void;
      getSettings?(): Promise<{ background: boolean; openAtLogin: boolean; notifications: boolean; platform: string }>;
      setSettings?(patch: { background?: boolean; openAtLogin?: boolean }): Promise<boolean>;
      getUpdateState?(): Promise<UpdateState>;
      checkForUpdates?(): Promise<UpdateState>;
      downloadUpdate?(): Promise<void>;
      installUpdate?(): Promise<void>;
      onUpdate?(cb: (s: UpdateState) => void): () => void;
      streamOpen?(id: string, env: RawRequest): void;
      streamClose?(id: string): void;
      onStream?(cb: (m: StreamMessage) => void): () => void;
    };
  }
}

/** What the main process reports about a long-lived response it reads for the renderer. */
export type StreamMessage =
  | { id: string; type: 'open'; status: number }
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'end'; error?: string };

const TIMEOUT_MS = 30_000;

function withTimeout<T>(p: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

function lower(h: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h ?? {})) out[k.toLowerCase()] = Array.isArray(v) ? v.join('\n') : String(v);
  return out;
}

export function platformName(): 'electron' | 'tauri' | 'android' | 'ios' | 'web' {
  if (window.otNative) return window.otNative.platform === 'tauri' ? 'tauri' : 'electron';
  const p = Capacitor.getPlatform();
  if (p === 'android' || p === 'ios') return p;
  return 'web';
}

export async function rawRequest(req: RawRequest, timeoutMs = TIMEOUT_MS): Promise<RawResponse> {
  if (window.otNative) return withTimeout(window.otNative.request(req), timeoutMs);

  if (Capacitor.isNativePlatform()) {
    const r = await withTimeout(
      CapacitorHttp.request({
        url: req.url,
        method: req.method,
        headers: req.headers,
        data: req.body,
        responseType: 'text',
        disableRedirects: true,
      }),
      timeoutMs,
    );
    const body = typeof r.data === 'string' ? r.data : r.data == null ? '' : JSON.stringify(r.data);
    return { status: r.status, headers: lower(r.headers), body };
  }

  const signal = AbortSignal.timeout(timeoutMs);
  if (import.meta.env.DEV) {
    const r = await fetch('/__ot', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req),
      signal,
    });
    if (!r.ok) throw new Error('network');
    return r.json();
  }

  const headers = { ...req.headers };
  delete headers.cookie; // browsers forbid it; production web builds use a token only
  const r = await fetch(req.url, { method: req.method, headers, body: req.body, redirect: 'manual', signal });
  const h: Record<string, string> = {};
  r.headers.forEach((v, k) => (h[k] = v));
  return { status: r.status, headers: h, body: await r.text() };
}

// ---- long-lived responses (the server's live channel) --------------------------

export interface StreamHandlers {
  /** The response started; anything but 200 is followed by onEnd. */
  onOpen(status: number): void;
  onText(text: string): void;
  /** The response ended or failed. Not called after the returned close(). */
  onEnd(error?: string): void;
}

let streamSeq = 0;

/**
 * Opens a request whose response body keeps coming (server-sent events) and hands the text
 * over as it arrives. Returns close(), or null where the platform cannot read a response
 * as a stream: the native Android HTTP plugin returns whole bodies only, so Android keeps polling.
 */
export function openStream(req: RawRequest, h: StreamHandlers): (() => void) | null {
  let closed = false;
  const guard: StreamHandlers = {
    onOpen: (st) => !closed && h.onOpen(st),
    onText: (x) => !closed && h.onText(x),
    onEnd: (e) => {
      if (closed) return;
      closed = true;
      h.onEnd(e);
    },
  };

  const n = window.otNative;
  if (n) {
    if (!n.streamOpen || !n.streamClose || !n.onStream) return null;
    const id = 's' + ++streamSeq;
    const off = n.onStream((m) => {
      if (m.id !== id) return;
      if (m.type === 'open') guard.onOpen(m.status);
      else if (m.type === 'text') guard.onText(m.text);
      else (off(), guard.onEnd(m.error));
    });
    n.streamOpen(id, req);
    return () => {
      closed = true;
      off();
      n.streamClose!(id);
    };
  }

  if (Capacitor.isNativePlatform()) return null;

  const ac = new AbortController();
  const r = import.meta.env.DEV
    ? fetch('/__ot_stream', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal: ac.signal })
    : fetch(req.url, {
        method: req.method,
        headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => k !== 'cookie')),
        body: req.body,
        redirect: 'manual',
        signal: ac.signal,
      });
  void (async () => {
    try {
      const res = await r;
      guard.onOpen(res.status);
      if (res.status !== 200 || !res.body) return guard.onEnd();
      const rd = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        guard.onText(dec.decode(value, { stream: true }));
      }
      guard.onEnd();
    } catch (e) {
      guard.onEnd(String((e as Error)?.message ?? e));
    }
  })();
  return () => {
    closed = true;
    ac.abort();
  };
}
