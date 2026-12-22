// The app's own side, written in Rust (src-tauri), as window.otNative: the rest of the app does
// not call Tauri itself. Only the Android widget and alarms have commands of their own (widget.ts).
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { StreamMessage, UpdateState } from '../api/transport';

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

/** Rust answers a failure with plain text, Java with { message }. */
const call = <T>(command: string, args?: Record<string, unknown>): Promise<T> =>
  invoke<T>(command, args).catch((e) => {
    throw e instanceof Error ? e : new Error(typeof e === 'string' ? e : (e?.message ?? JSON.stringify(e)));
  });
const report = (e: unknown) => console.error(e);

/** Saves one after another, so that the last one stays. */
function inTurn(save: (value: string | null) => Promise<void>): (value: string | null) => Promise<void> {
  let last: Promise<unknown> = Promise.resolve();
  return (value) => {
    const now = last.then(() => save(value));
    last = now.catch(() => {});
    return now;
  };
}

const IMPORTED = 'ot.imported';

/**
 * The first start after an update from the Electron or Capacitor app: their localStorage belonged
 * to another address. What is here already is newer and stays.
 */
async function importLegacy() {
  if (localStorage.getItem(IMPORTED)) return;
  const old = await call<Record<string, string>>('legacy_storage');
  for (const [key, value] of Object.entries(old)) if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
  localStorage.setItem(IMPORTED, '1');
}

/** Called once, before anything asks for window.otNative. */
export async function installTauri(): Promise<void> {
  const android = /\bAndroid\b/.test(navigator.userAgent);
  const imported = importLegacy().catch(report); // tried again at the next start
  const [onStream, onUpdate] = await Promise.all([channel<StreamMessage>('stream'), channel<UpdateState>('update')]);
  const opening = new Map<string, Promise<unknown>>();
  const common: Native = {
    platform: android ? 'android' : 'desktop',
    request: (env) => call('request', { env }),
    streamOpen(id, env) {
      opening.set(id, call('stream_open', { id, env }).catch(report));
    },
    streamClose(id) {
      // Not before it is open there.
      void opening.get(id)?.then(() => call('stream_close', { id })).catch(report);
      opening.delete(id);
    },
    onStream,
    getUpdateState: () => call('update_state'),
    checkForUpdates: () => call('check_update'),
    downloadUpdate: () => call('download_update'),
    installUpdate: () => call('install_update'),
    onUpdate,
  };

  if (android) {
    // Without a Keystore that works the session stays in localStorage.
    const session = await call<{ value?: string | null }>('plugin:opendoist|get_session').catch(report);
    window.otNative = {
      ...common,
      loadSession: () => session?.value ?? null,
      saveSession: inTurn((value) => call('plugin:opendoist|set_session', { value })),
    };
  } else {
    const [session, onNotifyAction] = await Promise.all([
      call<{ secure: boolean; value: string | null }>('load_session'),
      channel<NotifyAction>('notify-action'),
    ]);
    window.otNative = {
      ...common,
      ...(session.secure && {
        loadSession: () => session.value,
        saveSession: inTurn((value) => call('save_session', { value })),
      }),
      setReminders(items, active) {
        const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        call('set_reminders', { items: items.map((r) => ({ ...r, time: time(r.fireAt) })), active }).catch(report);
      },
      onNotifyAction,
      getSettings: () => call('get_settings'),
      setSettings: (patch) => call('set_settings', { patch }),
      allowNotifications: () => call('allow_notifications'),
    };
  }
  await imported;
}
