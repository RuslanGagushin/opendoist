// One HTTP function for every platform.
//  - Electron (Windows, macOS): the main process makes the request (no CORS, no Origin header).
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
      setReminders?(items: { id: string; taskId: string; title: string; fireAt: number }[]): void;
      onNotifyAction?(cb: (a: { action: 'open' | 'done'; taskId: string }) => void): () => void;
      getSettings?(): Promise<{ background: boolean; openAtLogin: boolean; notifications: boolean; platform: string }>;
      setSettings?(patch: { background?: boolean; openAtLogin?: boolean }): Promise<boolean>;
      getUpdateState?(): Promise<UpdateState>;
      checkForUpdates?(): Promise<UpdateState>;
      downloadUpdate?(): Promise<void>;
      installUpdate?(): Promise<void>;
      onUpdate?(cb: (s: UpdateState) => void): () => void;
    };
  }
}

const TIMEOUT_MS = 30_000;

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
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

export function platformName(): 'electron' | 'android' | 'ios' | 'web' {
  if (window.otNative) return 'electron';
  const p = Capacitor.getPlatform();
  if (p === 'android' || p === 'ios') return p;
  return 'web';
}

export async function rawRequest(req: RawRequest): Promise<RawResponse> {
  if (window.otNative) return withTimeout(window.otNative.request(req));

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
    );
    const body = typeof r.data === 'string' ? r.data : r.data == null ? '' : JSON.stringify(r.data);
    return { status: r.status, headers: lower(r.headers), body };
  }

  if (import.meta.env.DEV) {
    const r = await withTimeout(
      fetch('/__ot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) }),
    );
    if (!r.ok) throw new Error('network');
    return r.json();
  }

  const headers = { ...req.headers };
  delete headers.cookie; // browsers forbid it; production web builds use a token only
  const r = await withTimeout(fetch(req.url, { method: req.method, headers, body: req.body, redirect: 'manual' }));
  const h: Record<string, string> = {};
  r.headers.forEach((v, k) => (h[k] = v));
  return { status: r.status, headers: h, body: await r.text() };
}
