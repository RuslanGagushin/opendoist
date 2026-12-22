// Where the signed-in session (server and API token) is kept: encrypted by the system where the
// app can do that (Windows through Electron's safeStorage or, under Tauri, DPAPI, Android through the Keystore), and in
// localStorage elsewhere or when the system refuses.
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface Session {
  server: string;
  token: string;
}

interface SessionPlugin {
  get(): Promise<{ value?: string | null }>;
  set(o: { value: string | null }): Promise<void>;
}

export const SESSION_KEY = 'ot.session';
const vault = Capacitor.getPlatform() === 'android' ? registerPlugin<SessionPlugin>('OpenDoistSession') : null;
let fromVault: string | null = null;

function parse(s: string | null | undefined): Session | null {
  try {
    const v = JSON.parse(s ?? 'null') as Session | null;
    return v?.server && v.token ? v : null;
  } catch {
    return null;
  }
}

function saveLocal(value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, value);
    return true;
  } catch {
    return false;
  }
}

function readLocal(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

/** Android answers asynchronously: read the session once, before the store is loaded. */
export async function openSession(): Promise<void> {
  if (!vault) return;
  try {
    const old = readLocal(); // from an earlier version, or saved while the Keystore refused
    if (old) {
      await vault.set({ value: old });
      fromVault = old;
      saveLocal(null);
    } else fromVault = (await vault.get()).value ?? null;
  } catch {
    // the Keystore is unavailable: localStorage stays in use
  }
}

export function readSession(): Session | null {
  const local = readLocal();
  if (vault) return parse(local ?? fromVault);
  const native = window.otNative;
  if (local) {
    // Move a session saved by an earlier version into the system's storage.
    if (parse(local) && native?.saveSession?.(local)) saveLocal(null);
    return parse(local);
  }
  return parse(native?.loadSession?.());
}

/** Saves or, with null, forgets the session. False when it could not be kept anywhere. */
export function writeSession(session: Session | null): boolean {
  const value = session && JSON.stringify(session);
  if (vault) {
    if (value === null) saveLocal(null);
    vault.set({ value }).then(
      () => saveLocal(null),
      () => saveLocal(value),
    );
    return true;
  }
  if (window.otNative?.saveSession?.(value)) return saveLocal(null) || value !== null;
  return saveLocal(value);
}
