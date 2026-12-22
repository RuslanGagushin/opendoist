// The Tauri desktop app (src-tauri) seen through the same window.otNative as the Electron one
// (electron/preload.cjs), so the rest of the app does not know which of the two it runs in.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { StreamMessage } from '../api/transport';
import { SESSION_KEY } from './session';

type Native = NonNullable<Window['otNative']>;
type NotifyAction = Parameters<Parameters<NonNullable<Native['onNotifyAction']>>[0]>[0];

/** One listener on the Rust side for good: subscribing there takes a moment, and a stream's first news must not be missed. */
async function channel<T>(event: string): Promise<(cb: (message: T) => void) => () => void> {
  const subscribers = new Set<(message: T) => void>();
  await listen<T>(event, (e) => subscribers.forEach((cb) => cb(e.payload)));
  return (cb) => {
    subscribers.add(cb);
    return () => void subscribers.delete(cb);
  };
}

/** Rust answers a failure with plain text. */
const call = <T>(command: string, args?: Record<string, unknown>): Promise<T> =>
  invoke<T>(command, args).catch((e) => {
    throw e instanceof Error ? e : new Error(String(e));
  });
const report = (e: unknown) => console.error(e);

/** Called once, before anything asks for window.otNative. */
export async function installTauri(): Promise<void> {
  const [session, onStream, onNotifyAction] = await Promise.all([
    call<{ secure: boolean; value: string | null }>('load_session'),
    channel<StreamMessage>('stream'),
    channel<NotifyAction>('notify-action'),
  ]);
  let saving: Promise<unknown> = Promise.resolve();
  const opening = new Map<string, Promise<unknown>>();

  window.otNative = {
    platform: 'tauri',
    request: (env) => call('request', { env }),
    loadSession: () => session.value,
    saveSession(value) {
      if (!session.secure) return false;
      session.value = value;
      // One after another, so that the last one stays.
      saving = saving
        .then(() => call('save_session', { value }))
        .catch((e) => {
          report(e);
          if (value !== null && session.value === value) localStorage.setItem(SESSION_KEY, value);
        });
      return true;
    },
    setReminders(items, active) {
      const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      call('set_reminders', { items: items.map((r) => ({ ...r, time: time(r.fireAt) })), active }).catch(report);
    },
    onNotifyAction,
    getSettings: () => call('get_settings'),
    setSettings: (patch) => call('set_settings', { patch }),
    streamOpen(id, env) {
      opening.set(id, call('stream_open', { id, env }).catch(report));
    },
    streamClose(id) {
      // Not before it is open there.
      void opening.get(id)?.then(() => call('stream_close', { id })).catch(report);
      opening.delete(id);
    },
    onStream,
  };
}
