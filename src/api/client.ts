import { rawRequest, platformName, type RawRequest } from './transport';
import type { Comment, Label, Project, QuickAddResult, Reminder, Section, SyncPage, Task, User } from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }

  /**
   * The answer is not OpenTodo's: a proxy, a Wi-Fi sign-in page, a redirect. Its server answers
   * every API refusal with a JSON error of its own, so this says nothing about the request.
   */
  get foreign(): boolean {
    return this.code === `http_${this.status}`;
  }
}

const notOpenTodo = (status: number) => new ApiError(status, `http_${status}`, `HTTP ${status}`);

/** A create or change counts only when the answer is the saved item. */
function saved<T>(item: T): T {
  if (typeof (item as { id?: unknown } | null)?.id !== 'string') throw notOpenTodo(200);
  return item;
}

export function normalizeServer(input: string): string {
  let s = input.trim();
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s.replace(/\/+$/, '');
}

/** A host on this computer or in the home network, where a server often has no certificate. */
function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h.includes(':')) return h === '::1' || /^(f[cd]|fe[89ab])/.test(h);
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (!ip) return !h.includes('.') || /\.(local|lan|internal|localhost|home\.arpa)$/.test(h);
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

/** The same address without encryption, for a private host typed with no "https://"; null for any other. */
export function plainAddress(input: string): string | null {
  const s = input.trim();
  if (!s || /^[a-z]+:\/\//i.test(s)) return null;
  try {
    return isPrivateHost(new URL('http://' + s).hostname) ? normalizeServer('http://' + s) : null;
  } catch {
    return null;
  }
}

/** The names tokenFromSession gives, or gave in earlier versions. */
const OWN_TOKEN = /^OpenDoist (desktop|electron|tauri|android|ios|web) \d{4}-\d{2}-\d{2}$/;

interface CallOpts {
  method?: string;
  body?: unknown;
  token?: string | null;
  cookie?: string | null;
  idempotencyKey?: string;
  /** Give up on one attempt after this long (default 30 s). */
  timeoutMs?: number;
  /** Extra attempts after a network failure or timeout; only for requests that are safe to repeat. */
  retries?: number;
}

export class OpenDoistClient {
  constructor(
    public server: string,
    public token: string | null = null,
  ) {}

  async call<T>(path: string, o: CallOpts = {}): Promise<{ data: T; headers: Record<string, string> }> {
    const headers: Record<string, string> = { accept: 'application/json', 'accept-language': 'en' };
    const tok = o.token === undefined ? this.token : o.token;
    if (tok) headers.authorization = `Bearer ${tok}`;
    if (o.cookie) headers.cookie = o.cookie;
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    if (o.idempotencyKey) headers['idempotency-key'] = o.idempotencyKey;

    let res;
    for (let left = o.retries ?? 0; ; left--) {
      try {
        res = await rawRequest(
          {
            url: `${this.server}/api/v1${path}`,
            method: o.method ?? 'GET',
            headers,
            body: o.body === undefined ? undefined : JSON.stringify(o.body),
          },
          o.timeoutMs,
        );
        break;
      } catch (e) {
        if (left <= 0) throw new ApiError(0, 'network', String((e as Error)?.message ?? e));
      }
    }
    let data: unknown = null;
    if (res.body) {
      try {
        data = JSON.parse(res.body);
      } catch {
        data = undefined;
      }
    }
    // Below 200: what a browser reports for a redirect it was told not to follow.
    if (res.status < 200 || res.status >= 300) {
      const err = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
      if (typeof err?.code !== 'string') throw notOpenTodo(res.status);
      throw new ApiError(res.status, err.code, err.message ?? `HTTP ${res.status}`);
    }
    // A success is JSON or nothing at all (204).
    if (data === undefined) throw notOpenTodo(res.status);
    return { data: data as T, headers: res.headers };
  }

  async get<T>(path: string) {
    const { data } = await this.call<T>(path);
    if (!data) throw notOpenTodo(200);
    return data;
  }

  // ---- health and sign-in ------------------------------------------------

  async health(): Promise<{ status: string; version?: string }> {
    const h = await this.get<{ status: string; version?: string }>('/health');
    if (typeof h.status !== 'string') throw notOpenTodo(200);
    return h;
  }

  /**
   * Email + password sign-in that ends with a bearer token, as the docs describe
   * for non-browser clients: login → create token with the session cookie → logout.
   */
  async login(email: string, password: string): Promise<{ token: string } | { mfaChallenge: string }> {
    const r = await this.call<{ user?: User; mfaRequired?: boolean; challenge?: string }>('/auth/login', {
      method: 'POST',
      body: { email, password },
      token: null,
    });
    if (r.data.mfaRequired && r.data.challenge) return { mfaChallenge: r.data.challenge };
    return { token: await this.tokenFromSession(r.headers) };
  }

  async mfa(challenge: string, code: string): Promise<{ token: string }> {
    const r = await this.call('/auth/mfa', { method: 'POST', body: { challenge, code }, token: null });
    return { token: await this.tokenFromSession(r.headers) };
  }

  private async tokenFromSession(headers: Record<string, string>): Promise<string> {
    const cookie = (headers['set-cookie'] ?? '')
      .split('\n')
      .map((c) => c.split(';')[0].trim())
      .filter((c) => c.startsWith('opentodo_session='))
      .join('; ');
    if (!cookie) throw new ApiError(0, 'no_session', 'no_session');
    const name = `OpenDoist ${platformName()} ${new Date().toISOString().slice(0, 10)}`;
    try {
      const t = await this.call<{ secret: string }>('/tokens', {
        method: 'POST',
        body: { name, scope: 'full' },
        token: null,
        cookie,
      });
      return t.data.secret;
    } finally {
      this.call('/auth/logout', { method: 'POST', token: null, cookie }).catch(() => {});
    }
  }

  me() {
    return this.get<{ user: User; keep_open_subtasks?: boolean }>('/me');
  }

  /**
   * Revokes the token in use when this app made it at sign-in. A token the user pasted may serve
   * other programs too, so it is left alone. Throws when the server can't be reached.
   */
  async revokeOwnToken(): Promise<void> {
    try {
      const { data } = await this.call<{ auth?: { token_id?: string; token_name?: string } }>('/me', { timeoutMs: 8_000 });
      if (!data.auth?.token_id || !OWN_TOKEN.test(data.auth.token_name ?? '')) return;
      await this.call(`/tokens/${encodeURIComponent(data.auth.token_id)}`, { method: 'DELETE', timeoutMs: 8_000 });
    } catch (e) {
      if (!(e instanceof ApiError && !e.foreign && (e.status === 401 || e.status === 404))) throw e; // else already revoked
    }
  }

  // ---- collections -------------------------------------------------------

  async tasks() {
    return (await this.get<{ tasks: Task[] }>('/tasks')).tasks;
  }
  async projects() {
    return (await this.get<{ projects: Project[] }>('/projects')).projects;
  }
  async sections() {
    return (await this.get<{ sections: Section[] }>('/sections')).sections;
  }
  async labels() {
    return (await this.get<{ labels: Label[] }>('/labels')).labels;
  }
  async reminders() {
    return (await this.get<{ reminders: Reminder[] }>('/reminders')).reminders;
  }

  async create<T>(collection: string, body: object, key: string): Promise<T> {
    return saved((await this.call<T>(`/${collection}`, { method: 'POST', body, idempotencyKey: key })).data);
  }
  async patch<T>(collection: string, id: string, body: object): Promise<T> {
    return saved((await this.call<T>(`/${collection}/${encodeURIComponent(id)}`, { method: 'PATCH', body })).data);
  }
  async remove(collection: string, id: string): Promise<void> {
    try {
      await this.call(`/${collection}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (e) {
      // A DELETE that timed out may have succeeded already.
      if (e instanceof ApiError && e.status === 404 && !e.foreign) return;
      throw e;
    }
  }

  // ---- sync log (pull only; changes are still written through REST) -------

  /**
   * One exchange with the server's op log. This client never pushes ops: it reads what changed
   * after `cursor`, or, with `pushOnly`, only learns the head of the log. Either way the request
   * also tells the server this device's time zone, so "N minutes before" reminders of a task
   * without a zone fire at local time.
   */
  async sync(device: string, cursor: number, pushOnly = false) {
    const page = (
      await this.call<SyncPage>('/sync', {
        method: 'POST',
        body: { device, cursor, ops: [], features: pushOnly ? ['push_only'] : [], tzOffset: -new Date().getTimezoneOffset() },
        // A stalled connection after waking the phone fails fast and is tried once more; the
        // exchange only reads (ops: []), so repeating it is harmless.
        timeoutMs: 10_000,
        retries: 1,
      })
    ).data;
    if (typeof page?.cursor !== 'number') throw notOpenTodo(200);
    return page;
  }

  /** The live channel's request: the server wakes this device when another one changes something. */
  liveRequest(device: string): RawRequest {
    const headers: Record<string, string> = { accept: 'text/event-stream', 'cache-control': 'no-cache' };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    return { url: `${this.server}/api/v1/sync/events?device=${encodeURIComponent(device)}`, method: 'GET', headers };
  }

  /** One item by id, or null when it is gone. */
  async getOne<T>(collection: string, id: string): Promise<T | null> {
    try {
      return await this.get<T>(`/${collection}/${encodeURIComponent(id)}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404 && !e.foreign) return null;
      throw e;
    }
  }

  // ---- comments ----------------------------------------------------------

  async comments(taskId: string) {
    return (await this.get<{ comments: Comment[] }>(`/tasks/${encodeURIComponent(taskId)}/comments`)).comments;
  }
  async addComment(taskId: string, body: string) {
    return (await this.call<Comment>(`/tasks/${encodeURIComponent(taskId)}/comments`, { method: 'POST', body: { body } }))
      .data;
  }
  async deleteComment(id: string) {
    await this.call(`/comments/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  // ---- quick add ---------------------------------------------------------

  async parse(line: string): Promise<QuickAddResult> {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
      await this.call<QuickAddResult>('/quick-add/parse', {
        method: 'POST',
        body: {
          line,
          today: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
          now: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        },
      })
    ).data;
  }
}

export function newKey(): string {
  return crypto.randomUUID();
}
