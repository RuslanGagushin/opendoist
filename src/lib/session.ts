// Where the signed-in session (server and API token) is kept: encrypted by the system where the
// app can do that (Windows through DPAPI, Android through the Keystore), and in localStorage
// elsewhere or when the system refuses.
export interface Session {
  server: string;
  token: string;
}

const KEY = 'ot.session';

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
    if (value === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
    return true;
  } catch {
    return false;
  }
}

function readLocal(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** What localStorage has is the newer one: saved while the system refused, or by an earlier version. */
export function readSession(): Session | null {
  const local = readLocal();
  const session = parse(local);
  if (!session) return parse(window.otNative?.loadSession?.());
  window.otNative?.saveSession?.(local).then(
    () => readLocal() === local && saveLocal(null),
    () => {}, // it stays here
  );
  return session;
}

/** Saves or, with null, forgets the session. False when it could not be kept anywhere. */
export function writeSession(session: Session | null): boolean {
  const value = session && JSON.stringify(session);
  const save = window.otNative?.saveSession;
  if (!save) return saveLocal(value);
  if (value === null) saveLocal(null);
  save(value).then(
    () => saveLocal(null),
    () => saveLocal(value),
  );
  return true;
}
