// The server's live channel (GET /api/v1/sync/events): a server-sent event stream that only
// says "the log moved on to cursor N". The data itself still comes through the sync exchange,
// so a lost event costs nothing; polling stays as the fallback.
import type { RawRequest } from '../api/transport';
import { openStream } from '../api/transport';

export interface LiveHandlers {
  /** Connected: anything may have been missed meanwhile, so sync once. */
  onUp(): void;
  /** Another device (or a REST write) moved the log to this cursor. */
  onCursor(cursor: number): void;
  /** Disconnected; it reconnects by itself. */
  onDown(): void;
  /**
   * Answered 401, by the server or by something in between (a proxy, a Wi-Fi sign-in page): only a
   * request with a readable answer can tell. The channel keeps trying until stop().
   */
  onUnauthorized(): void;
}

/** Keeps the channel open, reconnecting with jittered backoff (1 s to 30 s). Returns stop(), or null if this platform cannot stream. */
export function startLive(request: () => RawRequest, h: LiveHandlers): ((() => void) & { reconnect(): void }) | null {
  let stopped = false;
  let close: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let up = false;

  const later = () => {
    if (stopped) return;
    if (up) (up = false), h.onDown();
    const wait = Math.min(30_000, 1_000 * 2 ** attempt++) * (0.5 + Math.random() / 2);
    timer = setTimeout(connect, wait);
  };

  const connect = () => {
    timer = null;
    if (stopped) return;
    if (!navigator.onLine) return; // the 'online' listener below tries again
    let buf = '';
    const c = openStream(request(), {
      onOpen(status) {
        if (status === 401) h.onUnauthorized();
        if (status !== 200) return; // tried again once the stream ends
        attempt = 0;
        up = true;
        h.onUp();
      },
      onText(text) {
        buf += text.replace(/\r\n?/g, '\n');
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          let event = 'message';
          let data = '';
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) data += line.slice(5).trim();
          }
          if (event !== 'ops') continue;
          try {
            const cursor = (JSON.parse(data) as { cursor?: unknown }).cursor;
            if (typeof cursor === 'number') h.onCursor(cursor);
          } catch {}
        }
      },
      onEnd() {
        close = null;
        later();
      },
    });
    if (!c) {
      stopped = true;
      return;
    }
    close = c;
  };

  const online = () => {
    if (!close && !timer && !stopped) (attempt = 0), connect();
  };
  window.addEventListener('online', online);
  connect();
  if (stopped && !close) {
    window.removeEventListener('online', online);
    return null;
  }
  const stop = () => {
    stopped = true;
    window.removeEventListener('online', online);
    if (timer) clearTimeout(timer);
    close?.();
    close = null;
    if (up) (up = false), h.onDown();
  };
  // A phone that slept leaves the stream dead without any notice: drop it and open a fresh one.
  stop.reconnect = () => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = null;
    close?.();
    close = null;
    if (up) (up = false), h.onDown();
    attempt = 0;
    connect();
  };
  return stop;
}
