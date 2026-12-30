import { markLocalChange } from '../lib/rowMotion';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { ApiError, OpenDoistClient, newKey } from '../api/client';
import type { Label, Project, Reminder, Section, Task, User } from '../api/types';
import { t, tn } from '../lib/i18n';
import { DEFAULT_SORT, type SortPref } from '../lib/sort';
import { readSession, writeSession } from '../lib/session';
import { clearCache, readCache, saveCache } from './cache';
import { applyOps, fieldClock, isTmp, mergePulled, resolveIds, uniqueById, withoutDeadRefs, type Coll, type Item, type Lists, type Op } from './ops';
import { hashOf, pushView, viewFromHash, type View } from './view';

export { byPos, type Op } from './ops';
export * from './selectors';
export { canGoForward, navDepth, viewFromHash, type View } from './view';

export type Theme = 'system' | 'light' | 'dark';

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  /** Stays until its cause is gone, not for a set time. */
  stays?: boolean;
}

export type ProjectDialog = { mode: 'new'; parentId?: string | null } | { mode: 'edit'; id: string } | null;
export type LabelDialog = { mode: 'new' } | { mode: 'edit'; id: string } | null;

export interface NewTask {
  title: string;
  description?: string;
  project_id?: string | null;
  section_id?: string | null;
  parent_id?: string | null;
  priority?: 1 | 2 | 3 | 4;
  due?: Task['due'];
  deadline?: string | null;
  estimate_minutes?: number | null;
  labels?: string[];
  recurrence?: string | null;
  position?: number;
  reminders?: Pick<Reminder, 'kind' | 'offset_minutes' | 'fire_at'>[];
}

// ---- outbox ---------------------------------------------------------------
//
// Every change is applied to the local copy at once and saved as an op in a
// durable outbox. The outbox is sent in order whenever the server can be
// reached. A create keeps its Idempotency-Key, so a retry after a timeout
// never makes a second row. New items get a local "tmp:" id until the server
// answers; the answer maps it to the real id everywhere.

interface Outbox {
  server: string | null;
  userId: string | null;
  ops: Op[];
  idMap: Record<string, string>;
}

interface State {
  server: string | null;
  token: string | null;
  user: User | null;
  keepOpenSubtasks: boolean;
  serverVersion: string | null;
  tasks: Task[];
  projects: Project[];
  sections: Section[];
  labels: Label[];
  reminders: Reminder[];
  loaded: boolean;
  offline: boolean;
  pending: number; // ops waiting in the outbox
  pendingTasks: Set<string>; // tasks with a change still on this device
  stuck: { id: string; text: string } | null; // the change the server keeps failing on, holding up the rest
  syncedAt: number | null; // when the server last confirmed a change or sent its data
  live: boolean; // the server's live channel is open: changes elsewhere arrive at once
  view: View;
  theme: Theme;
  simple: boolean; // simple mode: a plain look over the app, light or dark as `theme` says
  characterShortcuts: boolean;
  sidebarOpen: boolean;
  quickAdd: { open: boolean; defaults?: Partial<NewTask> };
  detailTaskId: string | null;
  projectDialog: ProjectDialog;
  labelDialog: LabelDialog;
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  bulkPop: 'date' | 'priority' | 'move' | null; // the bulk bar's open menu
  selected: Set<string>; // tasks picked for a bulk action (Shift+click, X, Shift+arrows)
  toasts: Toast[];
  projectLayout: Record<string, 'list' | 'board'>;
  showCompleted: Record<string, boolean>;
  sortPrefs: Record<string, SortPref>; // per view, kept on this device

  client(): OpenDoistClient;
  sortOf(key: string): SortPref;
  setSort(key: string, pref: SortPref): void;
  signIn(server: string, token: string): Promise<void>;
  signOut(): void;
  /** Full reload: every list from REST. On start, sign-in, by hand, and now and then to heal. */
  refresh(): Promise<void>;
  /** Only what changed since the last sync, read from the server's op log; a full reload when there is no cursor yet. */
  pull(options?: { onStartup?: boolean }): Promise<void>;
  flush(): Promise<void>;
  /** Give up on the change in `stuck`, so the ones behind it can go. */
  skipStuck(): Promise<void>;
  go(v: View): void;
  setTheme(t: Theme): void;
  setSimple(on: boolean): void;
  setCharacterShortcuts(enabled: boolean): void;
  set(p: Partial<State>): void;
  /** Shows a message; its id lets the caller replace it while it is still on screen. */
  toast(text: string, action?: Toast['action']): number;
  dismissToast(id: number): void;

  addTask(f: NewTask): Promise<Task | null>;
  updateTasks(changes: { id: string; patch: Partial<Task> }[]): boolean;
  updateTask(id: string, patch: Partial<Task>): Promise<void>;
  toggleTask(id: string, quiet?: boolean): Promise<(() => Promise<void>) | undefined>;
  completeTasks(ids: string[]): Promise<void>;
  deleteTask(id: string | string[]): Promise<void>;
  duplicateTask(id: string, due?: Task['due']): Promise<void>;

  addProject(p: { name: string; color: string; parent_id: string | null }): Promise<Project | null>;
  updateProject(id: string, patch: Partial<Project>): Promise<void>;
  archiveProject(id: string, archived: boolean): Promise<void>;
  deleteProject(id: string): Promise<void>;

  addSection(projectId: string, name: string): Promise<void>;
  updateSection(id: string, patch: Partial<Section>): Promise<void>;
  deleteSection(id: string): Promise<void>;

  addLabel(name: string, color: string): Promise<Label | null>;
  updateLabel(id: string, patch: Partial<Label>): Promise<void>;
  deleteLabel(id: string): Promise<void>;

  addReminder(taskId: string, r: Pick<Reminder, 'kind' | 'offset_minutes' | 'fire_at'>): Promise<void>;
  deleteReminder(id: string): Promise<void>;
}

// ---- persistence --------------------------------------------------------

function load<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

const session = readSession();
let cache = readCache<{
  tasks: Task[];
  projects: Project[];
  sections: Section[];
  labels: Label[];
  reminders?: Reminder[];
  user: User | null;
  keepOpenSubtasks?: boolean;
  syncedAt?: number;
  cursor?: number; // the op log position the lists above reflect
  generation?: string;
  fullAt?: number; // when the lists last came from a full reload
}>();
const prefs = load<{
  theme?: Theme;
  simple?: boolean;
  characterShortcuts?: boolean;
  projectLayout?: Record<string, 'list' | 'board'>;
  sortPrefs?: Record<string, SortPref>;
}>('ot.prefs', {});
const outbox: Outbox = load<Outbox>('ot.outbox', { server: null, userId: null, ops: [], idMap: {} });
/** The outbox as the UI shows it: how many changes wait, and which tasks they touch. */
function queued(): { pending: number; pendingTasks: Set<string> } {
  const ids = new Set<string>();
  for (const op of outbox.ops) {
    if (op.coll === 'tasks') ids.add(op.kind === 'create' ? op.local.id : op.target);
    else if (op.coll === 'reminders' && op.kind === 'create') ids.add((op.local as Reminder).task_id);
  }
  return { pending: outbox.ops.length, pendingTasks: ids };
}

let toastSeq = 1;
/** A full reload at least this often, even while pulls keep the lists up to date. */
const FULL_EVERY = 30 * 60_000;
/** 5xx answers to one change before the user is offered to skip it. */
const STUCK_AFTER = 3;
let lastFull = cache?.fullAt ?? 0;

/** This installation's device id for the sync API; made once, never shared between installs. */
export function deviceId(): string {
  let id = load<string | null>('ot.device', null);
  if (!id) {
    id = 'opendoist-client:' + newKey();
    save('ot.device', id);
  }
  return id;
}
let clientCache: OpenDoistClient | null = null;

/** The key a task's row is drawn under: a new task keeps its first one when the server names it, so its row stays the same row. */
const firstIds = new Map<string, string>();
export const rowKey = (id: string) => firstIds.get(id) ?? id;

/** An item's id now. Whoever held an id while the server named the item (an open question, a drag) may still pass the old one. */
export function currentId(id: string): string {
  return outbox.idMap[id] ?? id;
}

// All queued references are rewritten on creation. Only live Undo callbacks need old IDs.
outbox.ops = outbox.ops.map((op) => resolveIds(op, outbox.idMap));
outbox.idMap = {};

// The saved copy may be another account's (a sign-in cut short) or a moment older than the outbox.
if (cache && (!session || (outbox.userId && cache.user && cache.user.id !== outbox.userId))) cache = null;
const start: Lists = { tasks: [], projects: [], sections: [], labels: [], reminders: [] };
if (cache) {
  // A new item whose create has already been answered comes back from the log under its own id.
  const made = new Set(outbox.ops.map((op) => op.kind === 'create' && op.tmpId));
  const kept = <T extends Item>(xs: T[] | undefined) => (xs ?? []).filter((x) => !isTmp(x.id) || made.has(x.id));
  Object.assign(
    start,
    applyOps(
      { tasks: kept(cache.tasks), projects: kept(cache.projects), sections: kept(cache.sections), labels: kept(cache.labels), reminders: kept(cache.reminders) },
      outbox.ops,
    ),
  );
}

/** The change did not get a real answer: it stays queued. Anything else is OpenTodo's final word. */
function retryable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  return e.foreign || e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
}

/** OpenTodo itself refused the token. A 401 from something in between must not sign out. */
const signedOut = (e: unknown) => e instanceof ApiError && e.status === 401 && !e.foreign;

/** A view of a project or label under the id the server gave it; the same object when nothing changes. */
function mappedView(v: View, ids: Record<string, string>): View {
  return (v.kind === 'project' || v.kind === 'label') && ids[v.id] ? { ...v, id: ids[v.id] } : v;
}

/** Settings kept under `id` or `kind:id`, moved to the new id; the same object when there are none. */
function rekey<T>(record: Record<string, T>, from: string, to: string): Record<string, T> {
  const keys = Object.keys(record).filter((k) => k === from || k.endsWith(':' + from));
  if (!keys.length) return record;
  const out = { ...record };
  for (const k of keys) {
    out[k.slice(0, -from.length) + to] = out[k];
    delete out[k];
  }
  return out;
}

export const useStore = create<State>((set, get) => {
  const lists = (): Lists => {
    const s = get();
    return { tasks: s.tasks, projects: s.projects, sections: s.sections, labels: s.labels, reminders: s.reminders };
  };

  let epoch = 0;
  let writes = 0;
  let unsaved = false;
  const saveOutbox = () => {
    const data = { ...outbox, idMap: {} };
    const ok = save('ot.outbox', data) || (save('ot.cache', null) && save('ot.outbox', data));
    if (!ok && !get().toasts.some((toast) => toast.id === -1)) {
      set((s) => ({ toasts: [...s.toasts, { id: -1, text: t('storageFull'), stays: true }] }));
    }
    if (ok && unsaved) get().dismissToast(-1);
    unsaved = !ok;
    return ok;
  };

  const snapshot = () => {
    if (unsaved) return null;
    const s = get();
    return {
      tasks: s.tasks,
      projects: s.projects,
      sections: s.sections,
      labels: s.labels,
      reminders: s.reminders,
      user: s.user,
      keepOpenSubtasks: s.keepOpenSubtasks,
      syncedAt: s.syncedAt ?? undefined,
      cursor: cursor ?? undefined,
      generation: generation ?? undefined,
      fullAt: lastFull || undefined,
    };
  };
  const persist = () => saveCache(snapshot);

  // The op log position the lists reflect; null until a full reload has fixed one.
  let cursor: number | null = cache?.cursor ?? null;
  let generation: string | null = cache?.generation ?? null;
  // Writes the server refused, and how many of them a finished full reload has taken in.
  let refusals = 0;
  let refreshed = 0;
  const forgetLog = () => {
    cursor = null;
    generation = null;
    fieldClock.clear();
  };

  // Full reloads and pulls never overlap: each starts from what the previous one left.
  let chain: Promise<void> = Promise.resolve();
  const serial = (fn: () => Promise<void>) => {
    const session = epoch;
    const run = async () => { if (session === epoch) await fn(); };
    return (chain = chain.then(run, run));
  };
  let pullQueued: Promise<void> | null = null;

  /** Record a change: apply it locally, keep it in the outbox, try to send it. */
  const enqueue = (...ops: Op[]) => {
    if (!ops.length) return true;
    if (!get().token) return false;
    if (Object.keys(outbox.idMap).length) ops = ops.map((op) => resolveIds(op, outbox.idMap));
    outbox.ops.push(...ops);
    const saved = saveOutbox();
    const next = applyOps(lists(), ops);
    markLocalChange();
    set({ ...next, ...queued() });
    persist();
    void get().flush();
    return saved;
  };

  /** What the user calls an item: its title or name; a reminder goes by its task. */
  const titleOf = (coll: Coll, id: string, fallback?: Item): string => {
    let item = (lists()[coll] as Item[]).find((x) => x.id === id) ?? fallback;
    if (item && coll === 'reminders') {
      const taskId = currentId((item as Reminder).task_id);
      item = get().tasks.find((x) => x.id === taskId);
    }
    return String((item as { title?: string })?.title ?? (item as { name?: string })?.name ?? '');
  };
  const nameOf = (op: Op) =>
    op.kind === 'create' ? titleOf(op.coll, op.tmpId, op.local) : titleOf(op.coll, currentId(op.target)) || (op.kind === 'delete' ? (op.name ?? '') : '');

  const remove = (coll: Coll, target: string): Op => ({ id: newKey(), kind: 'delete', coll, target, name: titleOf(coll, target) });

  /** Takes an item back from the Trash. Links the server clears with the deletion (a task's section) are set again. */
  const restore = (coll: Coll, item: Item): Op => {
    const body: Record<string, unknown> = { deleted_at: null };
    for (const k of ['project_id', 'section_id', 'parent_id'] as const) if (k in item) body[k] = (item as unknown as Record<string, unknown>)[k] ?? null;
    return { id: newKey(), kind: 'patch', coll, target: item.id, body, restore: { ...item, deleted_at: null } as Item };
  };

  /** The last "deleted" messages, each with its changes the server has not refused. */
  let deletions: { toast: number; ops: Set<string> }[] = [];
  /** Sends a deletion and says so, with an Undo that sends `ops` (made then, from what is there then). */
  const deleted = (text: string, sent: Op[], ops: () => Op[]) => {
    const session = epoch;
    const toast = get().toast(text, { label: t('undo'), run: () => void (session === epoch && enqueue(...ops())) });
    deletions = [...deletions.filter((x) => get().toasts.some((shown) => shown.id === x.toast)), { toast, ops: new Set(sent.map((x) => x.id)) }];
    enqueue(...sent);
  };
  /** Parents before their sub-tasks. */
  const parentsFirst = (tasks: Task[]) => {
    const ids = new Set(tasks.map((x) => x.id));
    const isRoot = (x: Task) => !x.parent_id || !ids.has(x.parent_id);
    const out = tasks.filter(isRoot);
    for (const parent of out) out.push(...tasks.filter((x) => !isRoot(x) && x.parent_id === parent.id));
    return out;
  };

  /** Put the server's version of an item in place, then re-apply ops still waiting for it. */
  const reconcile = (coll: Coll, item: Item, confirmed?: string) => {
    let l = lists();
    const list = l[coll] as Item[];
    l = { ...l, [coll]: list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item] } as Lists;
    const waiting = outbox.ops.filter((op) => op.id !== confirmed && op.coll === coll && op.kind !== 'create' && op.target === item.id);
    set(applyOps(l, waiting));
  };

  /** A create came back: swap its tmp id for the server id in state, in waiting ops and in the UI. */
  const mapId = (tmpId: string, realId: string) => {
    // Kept until sign-out: an Undo, an address or an open form may hold the old id for a long time.
    outbox.idMap[tmpId] = realId;
    firstIds.set(realId, tmpId);
    const m = { [tmpId]: realId };
    outbox.ops = outbox.ops.map((op) => resolveIds(op, m));
    const s = get();
    const fix = <T extends { id: string }>(xs: T[]) => {
      const out = resolveIds(xs, m);
      return out === xs ? xs : uniqueById(out);
    };
    const view = mappedView(s.view, m);
    if (view !== s.view) history.replaceState(history.state, '', hashOf(view)); // the state holds the Back depth
    // A new project's or label's settings follow it. Saved before the rows redraw and read them.
    const projectLayout = rekey(s.projectLayout, tmpId, realId);
    const sortPrefs = rekey(s.sortPrefs, tmpId, realId);
    if (projectLayout !== s.projectLayout || sortPrefs !== s.sortPrefs) save('ot.prefs', { ...load('ot.prefs', {}), projectLayout, sortPrefs });
    try {
      const folded = localStorage.getItem('ot.c.p.' + tmpId); // the sidebar's folded sub-projects
      if (folded !== null) {
        localStorage.setItem('ot.c.p.' + realId, folded);
        localStorage.removeItem('ot.c.p.' + tmpId);
      }
    } catch {
      // no room: the project shows unfolded
    }
    set({
      projectLayout,
      sortPrefs,
      showCompleted: rekey(s.showCompleted, tmpId, realId),
      tasks: fix(s.tasks),
      projects: fix(s.projects),
      sections: fix(s.sections),
      labels: fix(s.labels),
      reminders: fix(s.reminders),
      view,
      quickAdd: resolveIds(s.quickAdd, m),
      projectDialog: resolveIds(s.projectDialog, m),
      labelDialog: resolveIds(s.labelDialog, m),
      selected: new Set([...s.selected].map((id) => m[id] ?? id)),
      detailTaskId: s.detailTaskId ? (m[s.detailTaskId] ?? s.detailTaskId) : null,
      ...queued(),
    });
  };

  let flushing: Promise<void> | null = null;
  let backoff = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let failing = { id: '', times: 0 }; // the op that last got a 5xx or an answer that is not OpenTodo's

  /** After a few such answers for the same op from a server that is otherwise well, let the user skip it. */
  const noteFailure = async (op: Op, session: number) => {
    failing = { id: op.id, times: failing.id === op.id ? failing.times + 1 : 1 };
    if (failing.times < STUCK_AFTER || get().stuck) return;
    const well = await get().client().health().then(() => true, () => false);
    if (!well || session !== epoch || outbox.ops[0]?.id !== op.id) return;
    set({ stuck: { id: op.id, text: nameOf(op) } });
  };

  const send = async (op: Op, session: number) => {
    const c = get().client();
    if (op.kind === 'create') {
      const body = withoutDeadRefs(resolveIds(op, outbox.idMap));
      if (!body) return void refusals++; // it belonged to something refused: a full reload drops it here
      const item = await c.create<Item>(op.coll, body, op.key);
      if (session !== epoch) return;
      mapId(op.tmpId, item.id);
      reconcile(op.coll, item);
      return;
    }
    const target = currentId(op.target);
    if (isTmp(target)) return; // its create was refused, nothing to change
    if (op.kind === 'patch') {
      try {
        // A repeated completion PATCH advances a series again, even with the same request key.
        if (op.occurrence) {
          const task = await c.getOne<Task>('tasks', target);
          if (session !== epoch || !task) return;
          if (task.completed_at || task.due?.date !== op.occurrence || !task.recurrence) return reconcile('tasks', task, op.id);
        }
        if (op.undo) {
          // The server reserves the old date until its completion record is removed.
          if (!op.undo.record) {
            const date = (op.body.due as Task['due'])?.date;
            const record = (await c.tasks()).find((x) =>
              x.series_id === target && x.occurrence_date === date && x.completed_at === op.undo!.at);
            if (session !== epoch) return;
            op.undo.record = record?.id ?? '';
            if (!saveOutbox()) throw new Error(t('storageFull'));
          }
          const record = op.undo.record;
          if (record) {
            // A retry after a lost response finds it already gone.
            await c.remove('tasks', record).catch((e) => {
              if (!(e instanceof ApiError && e.status === 404 && !e.foreign)) throw e;
            });
            if (session !== epoch) return;
            set({ tasks: get().tasks.filter((x) => x.id !== record) });
          }
        }
        const body = withoutDeadRefs(resolveIds(op, outbox.idMap));
        if (!body) return void refusals++;
        const item = await c.patch<Item>(op.coll, target, body);
        if (session !== epoch) return;
        if (op.occurrence) markLocalChange(); // the repeating task just completed comes back with its next date
        reconcile(op.coll, item, op.id);
      } catch (e) {
        if (op.undo?.record && session === epoch && !retryable(e) && e instanceof ApiError && e.status !== 401) {
          await c.patch('tasks', op.undo.record, { deleted_at: null }).catch(() => {});
        }
        if (e instanceof ApiError && e.status === 404 && !e.foreign) return void (op.restore && refusals++); // deleted elsewhere (for good, when it was to be restored)
        throw e;
      }
    } else await c.remove(op.coll, target);
  };

  /** Every list from REST, with the changes still waiting in the outbox laid on top. */
  const fullLoad = async (): Promise<void> => {
    if (!get().token) return;
    const session = epoch;
    await get().flush();
    if (session !== epoch) return;
    const c = get().client();
    const upTo = refusals;
    try {
      const before = writes;
      // The log's head first: whatever is written after it is pulled again later (harmless,
      // ops are idempotent), so nothing between this answer and the lists can be missed.
      const head = await c.sync(deviceId(), 0, true).catch((e) => {
        if (signedOut(e)) throw e;
        return null; // no sync log: every later pull is a full reload
      });
      if (session !== epoch) return;
      const [tasks, projects, sections, labels, reminders, health, me] = await Promise.all([
        c.tasks(),
        c.projects(),
        c.sections(),
        c.labels(),
        c.reminders().catch((e) => {
          if (e instanceof ApiError && e.status === 404) return get().reminders;
          throw e;
        }),
        c.health().catch(() => null),
        c.me().catch(() => null),
      ]);
      if (session !== epoch) return;
      // A write may have left the queue after its list was already downloaded.
      if (before !== writes) return fullLoad();
      let l: Lists = {
        tasks: tasks.filter((x) => !x.deleted_at),
        projects: projects.filter((x) => !x.deleted_at),
        sections: sections.filter((x) => !x.deleted_at),
        labels: labels.filter((x) => !x.deleted_at),
        reminders: reminders.filter((x) => !x.deleted_at),
      };
      l = applyOps(l, outbox.ops);
      fieldClock.clear();
      cursor = head?.cursor ?? null;
      generation = head?.generation ?? null;
      lastFull = Date.now();
      refreshed = upTo;
      set({ ...l, user: me?.user ?? get().user, keepOpenSubtasks: me ? !!me.keep_open_subtasks : get().keepOpenSubtasks, loaded: true, offline: false, serverVersion: health?.version ?? null, syncedAt: Date.now() });
      persist();
    } catch (e) {
      if (session !== epoch) return;
      if (signedOut(e)) return get().signOut();
      set({ offline: true, loaded: true });
    }
  };

  /** What changed since `cursor`, page by page; falls back to a full reload when the log cannot be followed. */
  const pullLog = async (onStartup: boolean) => {
    if (!get().token) return;
    const session = epoch;
    await get().flush();
    if (session !== epoch) return;
    // Heal now and then: a field this client could not order (see fieldClock) is set right again.
    if (cursor === null || Date.now() - lastFull > FULL_EVERY) return fullLoad();
    const c = get().client();
    let missing: { coll: Coll; id: string }[] = [];
    let nextCursor = cursor;
    try {
      // Each page is laid on the lists as they are after the request, so an edit made
      // meanwhile is kept (it is in the outbox, which goes on top again).
      for (let more = true, pages = 0; more && pages < 200; pages++) {
        const page = await c.sync(deviceId(), nextCursor);
        if (session !== epoch) return;
        // A server restored from a backup starts a new log: its cursors mean nothing here.
        if (page.generation && generation && page.generation !== generation) return fullLoad();
        if (page.generation) generation = page.generation;
        const r = mergePulled(lists(), page.ops ?? [], page.purged, outbox.ops);
        set(r.lists);
        missing = missing.concat(r.missing);
        nextCursor = page.cursor;
        more = !!page.hasMore;
      }
      if (missing.length > 20) {
        forgetLog();
        return fullLoad();
      }
      for (const { coll, id } of missing) {
        const item = await c.getOne<Item>(coll, id);
        if (session !== epoch) return;
        if (item && !item.deleted_at) reconcile(coll, item);
      }
      if (cursor === null) return fullLoad();
      cursor = nextCursor;
      set({ offline: false, syncedAt: Date.now() });
      persist();
      // Only a full reload reads the version; after a start from the cache, fetch it in the background.
      if (!get().serverVersion)
        void c.health().then((h) => { if (session === epoch) set({ serverVersion: h.version ?? null }); }, () => {});
    } catch (e) {
      if (session !== epoch) return;
      if (signedOut(e)) return get().signOut();
      if (missing.length) forgetLog();
      if (onStartup || !retryable(e)) return fullLoad();
      set({ offline: true });
    }
  };

  const resetSession = () => {
    epoch++;
    forgetLog();
    refusals = refreshed = 0;
    outbox.idMap = {};
    chain = Promise.resolve();
    pullQueued = flushing = null;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    backoff = 0;
    set({
      selected: new Set(), toasts: [], detailTaskId: null, quickAdd: { open: false },
      projectDialog: null, labelDialog: null, bulkPop: null, serverVersion: null, stuck: null,
    });
  };

  const drain = async (session: number) => {
    if (retryTimer) clearTimeout(retryTimer), (retryTimer = null);
    while (outbox.ops.length) {
      const op = outbox.ops[0];
      try {
        await send(op, session);
      } catch (e) {
        if (session !== epoch) return;
        if (signedOut(e)) {
          get().signOut();
          return;
        }
        if (retryable(e)) {
          // Unreachable, failing (5xx, 429, 408) or answered by something else: changes wait on this device.
          set({ offline: true });
          persist();
          // One of them may be about this op alone (a proxy refusing its size): offer to skip it.
          if (e instanceof ApiError && (e.status >= 500 || (e.foreign && e.status !== 408 && e.status !== 429))) await noteFailure(op, session);
          if (session !== epoch) return;
          backoff = Math.min(backoff ? backoff * 2 : 5_000, 60_000);
          retryTimer = setTimeout(() => void get().flush(), backoff * (0.75 + Math.random() / 2));
          return;
        }
        fail(e, op); // a final answer: drop the op and take the server's state
        refusals++; // until a full reload succeeds, through retries too
      }
      if (session !== epoch) return;
      writes++;
      outbox.ops.shift();
      saveOutbox();
      backoff = 0;
      set({ ...queued(), offline: false, stuck: null, syncedAt: Date.now() });
      // Batched edits are already cached. Checkpoint new IDs and server-generated dates immediately.
      if (!outbox.ops.length || op.kind === 'create' || (op.kind === 'patch' && op.occurrence)) persist();
    }
    if (refusals > refreshed) void get().refresh();
  };

  /** The last "completed" message: the next one takes its place, so its Undo brings back the whole run. */
  let lastDone: { toast: number; count: number; undo: () => Promise<void> } | null = null;

  const complete = (ids: string[], quiet = false) => {
    const session = epoch;
    const all = get().tasks;
    const byId = new Map(all.map((task) => [task.id, task]));
    const chosen = new Set(ids.map(currentId).filter((id) => byId.has(id) && !byId.get(id)!.completed_at));
    if (!chosen.size) return;
    const count = chosen.size;
    const children = new Map<string, string[]>();
    for (const task of get().keepOpenSubtasks ? [] : all) {
      if (!task.parent_id || task.completed_at) continue;
      if (!children.has(task.parent_id)) children.set(task.parent_id, []);
      children.get(task.parent_id)!.push(task.id);
    }
    // Iteration visits newly added children once, even when both parent and child were selected.
    for (const id of chosen) {
      if (!byId.get(id)!.recurrence) for (const child of children.get(id) ?? []) chosen.add(child);
    }
    const now = Date.now();
    const tasks = [...chosen].map((id) => byId.get(id)!);
    get().updateTasks(tasks.map(({ id }) => ({ id, patch: { completed_at: now } })));
    const undo = async () => {
      if (session !== epoch) return;
      enqueue(...tasks.map((task): Op => ({
        id: newKey(), kind: 'patch', coll: 'tasks', target: currentId(task.id),
        body: task.recurrence ? { due: task.due, completed_at: null } : { completed_at: null },
        undo: task.recurrence && task.due ? { at: now } : undefined,
      })));
      await get().flush();
    };
    if (!quiet) {
      const earlier = get().toasts.some((x) => x.id === lastDone?.toast) ? lastDone : null;
      const n = count + (earlier?.count ?? 0);
      const undoAll = async () => {
        await Promise.all([undo(), earlier?.undo()]); // both at once: sending may wait for a connection
      };
      if (earlier) get().dismissToast(earlier.toast);
      const text = n === 1 ? t('taskCompleted', { name: tasks[0].title }) : tn('tasksCompleted', n);
      lastDone = { toast: get().toast(text, { label: t('undo'), run: undoAll }), count: n, undo: undoAll };
    }
    return undo;
  };

  let refusalToasts: number[] = [];
  /** The change is lost: say which one, until dismissed. Only the last few, so they do not cover the screen. */
  const fail = (e: unknown, op: Op) => {
    const msg = e instanceof ApiError ? e.message : String(e);
    const name = nameOf(op);
    const text = name ? t('syncErrorNamed', { name, msg }) : t('syncError', { msg });
    const id = toastSeq++;
    refusalToasts = [...refusalToasts, id];
    const old = refusalToasts.splice(0, refusalToasts.length - 3);
    // Nothing of a deletion went through: its "deleted" message is wrong.
    for (const x of deletions) if (x.ops.delete(op.id) && !x.ops.size) old.push(x.toast);
    set((s) => ({ toasts: [...s.toasts.filter((x) => !old.includes(x.id)), { id, text, stays: true }] }));
  };

  return {
    server: session?.server ?? null,
    token: session?.token ?? null,
    user: cache?.user ?? null,
    keepOpenSubtasks: cache?.keepOpenSubtasks ?? false,
    serverVersion: null,
    tasks: start.tasks,
    projects: start.projects,
    sections: start.sections,
    labels: start.labels,
    reminders: start.reminders,
    loaded: !!cache,
    offline: false,
    ...queued(),
    stuck: null,
    syncedAt: cache?.syncedAt ?? null,
    live: false,
    view: viewFromHash(),
    theme: prefs.theme ?? 'system',
    simple: prefs.simple === true,
    characterShortcuts: prefs.characterShortcuts ?? true,
    sidebarOpen: window.innerWidth >= 768,
    quickAdd: { open: false },
    detailTaskId: null,
    projectDialog: null,
    labelDialog: null,
    settingsOpen: false,
    shortcutsOpen: false,
    selected: new Set(),
    bulkPop: null,
    toasts: [],
    projectLayout: prefs.projectLayout ?? {},
    showCompleted: {},
    sortPrefs: prefs.sortPrefs ?? {},

    sortOf(key) {
      return get().sortPrefs[key] ?? DEFAULT_SORT;
    },
    setSort(key, pref) {
      const sortPrefs = { ...get().sortPrefs, [key]: pref };
      markLocalChange();
      set({ sortPrefs });
      save('ot.prefs', { ...load('ot.prefs', {}), sortPrefs });
    },

    client() {
      const { server, token } = get();
      if (!clientCache || clientCache.server !== server || clientCache.token !== token) {
        clientCache = new OpenDoistClient(server ?? '', token);
      }
      return clientCache;
    },

    async signIn(server, token) {
      const c = new OpenDoistClient(server, token);
      const session = epoch;
      const me = await c.me();
      if (session !== epoch) return;
      resetSession();
      void clearCache();
      // Changes made before a sign-out are kept only for the same account on the same server.
      if (outbox.server !== server || outbox.userId !== me.user.id) {
        outbox.server = server;
        outbox.userId = me.user.id;
        outbox.ops = [];
        outbox.idMap = {};
        if (!saveOutbox()) {
          writeSession(null);
          throw new Error(t('storageFull'));
        }
      }
      if (!writeSession({ server, token })) throw new Error(t('storageFull'));
      set({ server, token, user: me.user, keepOpenSubtasks: !!me.keep_open_subtasks, loaded: false, tasks: [], projects: [], sections: [], labels: [], reminders: [], ...queued() });
      await get().refresh();
    },

    signOut() {
      writeSession(null);
      void clearCache();
      resetSession();
      set({ server: null, token: null, user: null, keepOpenSubtasks: false, tasks: [], projects: [], sections: [], labels: [], reminders: [], loaded: false, syncedAt: null });
    },

    async flush() {
      if (flushing) return flushing;
      if (!get().token || !outbox.ops.length) return;
      const session = epoch;
      flushing = drain(session).finally(() => {
        if (session === epoch) flushing = null;
      });
      return flushing;
    },

    async skipStuck() {
      const { stuck } = get();
      if (!stuck) return;
      await flushing; // it may be on its way right now, and may get through
      if (get().stuck?.id !== stuck.id || outbox.ops[0]?.id !== stuck.id) return;
      outbox.ops.shift();
      refusals++;
      backoff = 0;
      saveOutbox();
      set({ ...queued(), stuck: null });
      await get().refresh(); // sends the rest, then takes the server's state
    },

    refresh() {
      return serial(fullLoad);
    },

    pull({ onStartup = false } = {}) {
      if (!get().token) return Promise.resolve();
      // One waiting pull is enough: when it starts it reads everything up to the newest cursor.
      if (!pullQueued)
        pullQueued = serial(async () => {
          pullQueued = null;
          await pullLog(onStartup);
        });
      return pullQueued;
    },

    go(v) {
      if (location.hash !== hashOf(v)) {
        pushView(v);
      }
      set({ view: v, detailTaskId: null, selected: new Set(), sidebarOpen: window.innerWidth >= 768 ? get().sidebarOpen : false });
    },

    setTheme(theme) {
      set({ theme });
      save('ot.prefs', { ...load('ot.prefs', {}), theme });
    },

    setSimple(simple) {
      set({ simple });
      save('ot.prefs', { ...load('ot.prefs', {}), simple });
    },

    setCharacterShortcuts(characterShortcuts) {
      set({ characterShortcuts });
      save('ot.prefs', { ...load('ot.prefs', {}), characterShortcuts });
    },

    set(p) {
      set(p);
      if (p.projectLayout) save('ot.prefs', { ...load('ot.prefs', {}), projectLayout: p.projectLayout });
    },

    toast(text, action) {
      const id = toastSeq++;
      set((s) => ({ toasts: [...s.toasts, { id, text, action }] }));
      return id;
    },
    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
    },

    // ---- tasks -------------------------------------------------------------

    async addTask(f) {
      const key = newKey();
      const tmpId = 'tmp:' + key;
      const now = Date.now();
      const body: Record<string, unknown> = { title: f.title };
      for (const k of ['description', 'project_id', 'section_id', 'parent_id', 'priority', 'due', 'deadline', 'estimate_minutes', 'labels', 'recurrence', 'position'] as const) {
        if (f[k] !== undefined && f[k] !== null && !(Array.isArray(f[k]) && !(f[k] as unknown[]).length)) body[k] = f[k];
      }
      const local: Task = {
        id: tmpId,
        title: f.title,
        description: f.description ?? '',
        project_id: f.project_id ?? null,
        section_id: f.section_id ?? null,
        parent_id: f.parent_id ?? null,
        priority: f.priority ?? 4,
        due: f.due ?? null,
        deadline: f.deadline ?? null,
        ...(f.estimate_minutes ? { estimate_minutes: f.estimate_minutes } : {}),
        labels: f.labels ?? [],
        recurrence: f.recurrence ?? null,
        position: f.position ?? now,
        completed_at: null,
        deleted_at: null,
        created_at: now,
      };
      enqueue({ id: newKey(), kind: 'create', coll: 'tasks', tmpId, key, body, local });
      for (const r of f.reminders ?? []) await get().addReminder(tmpId, r);
      return local;
    },

    updateTasks(changes) {
      const tasks = new Map(get().tasks.map((task) => [task.id, task]));
      const ops: Op[] = [];
      for (const change of changes) {
        const id = currentId(change.id);
        const { patch } = change;
        const task = tasks.get(id);
        if (!task) continue;
        const occurrence = patch.completed_at && task.recurrence ? task.due?.date : undefined;
        ops.push({ id: newKey(), kind: 'patch', coll: 'tasks', target: id, body: patch, occurrence });
      }
      return enqueue(...ops);
    },

    async updateTask(id, patch) {
      get().updateTasks([{ id, patch }]);
    },

    async completeTasks(ids) {
      complete(ids);
      set({ selected: new Set() });
    },

    async toggleTask(id, quiet = false) {
      id = currentId(id); // the row may have been ticked just before the server named the task
      const task = get().tasks.find((x) => x.id === id);
      if (!task) return;
      if (task.completed_at) {
        await get().updateTask(id, { completed_at: null });
        return;
      }
      return complete([id], quiet);
    },

    async duplicateTask(id, due) {
      id = currentId(id);
      const task = get().tasks.find((x) => x.id === id);
      if (!task) return;
      await get().addTask({
        title: task.title,
        description: task.description,
        project_id: task.project_id,
        section_id: task.section_id,
        parent_id: task.parent_id,
        priority: task.priority,
        due: due === undefined ? task.due : due,
        deadline: task.deadline,
        estimate_minutes: task.estimate_minutes ?? null,
        labels: task.labels,
        recurrence: due === null ? null : task.recurrence,
        position: task.position + 0.5,
      });
    },

    async deleteTask(id) {
      const all = get().tasks;
      const ids = new Set((Array.isArray(id) ? id : [id]).map(currentId));
      const chosen = all.filter((x) => ids.has(x.id));
      for (const parent of ids) for (const x of all) if (x.parent_id === parent) ids.add(x.id);
      const detail = get().detailTaskId;
      if (detail && ids.has(detail)) set({ detailTaskId: null });
      const gone = parentsFirst(all.filter((x) => ids.has(x.id)));
      const ops = [...ids].reverse().map((x) => remove('tasks', x));
      if (!chosen.length) return void enqueue(...ops);
      deleted(tn('tasksDeleted', chosen.length, { name: chosen[0].title }), ops, () => gone.map((x) => restore('tasks', x)));
    },

    // ---- projects ----------------------------------------------------------

    async addProject(p) {
      const key = newKey();
      const tmpId = 'tmp:' + key;
      const body: Record<string, unknown> = { name: p.name, color: p.color };
      if (p.parent_id) body.parent_id = p.parent_id;
      const siblings = get().projects.filter((x) => (x.parent_id ?? null) === p.parent_id);
      const local: Project = {
        id: tmpId,
        name: p.name,
        color: p.color,
        parent_id: p.parent_id,
        archived: false,
        position: siblings.length ? Math.max(...siblings.map((x) => x.position)) + 1 : Date.now(),
        deleted_at: null,
        created_at: Date.now(),
      };
      enqueue({ id: newKey(), kind: 'create', coll: 'projects', tmpId, key, body, local });
      return local;
    },

    async updateProject(id, patch) {
      id = currentId(id);
      if (!get().projects.some((x) => x.id === id)) return;
      enqueue({ id: newKey(), kind: 'patch', coll: 'projects', target: id, body: patch });
    },

    async archiveProject(id, archived) {
      id = currentId(id);
      const p = get().projects.find((x) => x.id === id);
      if (!p) return;
      await get().updateProject(id, { archived });
      if (archived) get().toast(t('projectArchived'), { label: t('undo'), run: () => void get().archiveProject(currentId(id), false) });
    },

    async deleteProject(id) {
      const s = get();
      const ids = [currentId(id)];
      for (let i = 0; i < ids.length; i++) for (const p of s.projects) if (p.parent_id === ids[i] && !ids.includes(p.id)) ids.push(p.id);
      if (s.view.kind === 'project' && ids.includes(s.view.id)) get().go({ kind: 'inbox' });
      const inside = s.tasks.filter((x) => x.project_id && ids.includes(x.project_id));
      const open = inside.filter((x) => !x.completed_at);
      const projects = ids.flatMap((x) => s.projects.find((p) => p.id === x) ?? []);
      const sections = s.sections.filter((x) => ids.includes(x.project_id));
      const ops = [...open.map((x) => remove('tasks', x.id)), ...ids.reverse().map((x) => remove('projects', x))];
      const undo = () => [
        ...projects.map((x) => restore('projects', x)),
        ...sections.map((x) => restore('sections', x)),
        ...parentsFirst(inside).map((x) => restore('tasks', x)),
      ];
      if (projects.length) deleted(t('itemDeleted', { name: projects[0].name }), ops, undo);
      else enqueue(...ops);
      // Completed tasks of the project go with it on the server; hide them here too.
      set((st) => ({ tasks: st.tasks.filter((x) => !(x.project_id && ids.includes(x.project_id))) }));
      persist();
    },

    // ---- sections ----------------------------------------------------------

    async addSection(projectId, name) {
      projectId = currentId(projectId);
      const key = newKey();
      const tmpId = 'tmp:' + key;
      const siblings = get().sections.filter((x) => x.project_id === projectId);
      const local: Section = {
        id: tmpId,
        name,
        project_id: projectId,
        color: null,
        position: siblings.length ? Math.max(...siblings.map((x) => x.position)) + 1 : Date.now(),
        deleted_at: null,
        created_at: Date.now(),
      };
      enqueue({ id: newKey(), kind: 'create', coll: 'sections', tmpId, key, body: { name, project_id: projectId }, local });
    },
    async updateSection(id, patch) {
      id = currentId(id);
      if (!get().sections.some((x) => x.id === id)) return;
      enqueue({ id: newKey(), kind: 'patch', coll: 'sections', target: id, body: patch });
    },
    async deleteSection(id) {
      id = currentId(id);
      const section = get().sections.find((x) => x.id === id);
      const inside = get().tasks.filter((x) => x.section_id === id);
      const open = inside.filter((x) => !x.completed_at);
      const ops = [...open.map((x) => remove('tasks', x.id)), remove('sections', id)];
      if (!section) return void enqueue(...ops);
      // The server takes its completed tasks out of the section: Undo puts them back too.
      deleted(t('itemDeleted', { name: section.name }), ops, () => [restore('sections', section), ...parentsFirst(inside).map((x) => restore('tasks', x))]);
    },

    // ---- labels ------------------------------------------------------------

    async addLabel(name, color) {
      const key = newKey();
      const tmpId = 'tmp:' + key;
      const local: Label = { id: tmpId, name, color, position: Date.now(), deleted_at: null, created_at: Date.now() };
      enqueue({ id: newKey(), kind: 'create', coll: 'labels', tmpId, key, body: { name, color }, local });
      return local;
    },
    async updateLabel(id, patch) {
      id = currentId(id);
      if (!get().labels.some((x) => x.id === id)) return;
      enqueue({ id: newKey(), kind: 'patch', coll: 'labels', target: id, body: patch });
    },
    // ---- reminders ---------------------------------------------------------

    async addReminder(taskId, r) {
      const key = newKey();
      const tmpId = 'tmp:' + key;
      const body: Record<string, unknown> = { task_id: taskId, kind: r.kind };
      if (r.offset_minutes !== null && r.offset_minutes !== undefined) body.offset_minutes = r.offset_minutes;
      if (r.fire_at !== null && r.fire_at !== undefined) body.fire_at = r.fire_at;
      const local: Reminder = {
        id: tmpId,
        task_id: taskId,
        kind: r.kind,
        offset_minutes: r.offset_minutes ?? null,
        fire_at: r.fire_at ?? null,
        dismissed_at: null,
        deleted_at: null,
        created_at: Date.now(),
      };
      // A reminder on a task not yet on the server waits behind the task's create in the queue.
      enqueue({ id: newKey(), kind: 'create', coll: 'reminders', tmpId, key, body, local });
    },
    async deleteReminder(id) {
      enqueue(remove('reminders', currentId(id)));
    },

    async deleteLabel(id) {
      id = currentId(id);
      if (get().view.kind === 'label') get().go({ kind: 'filters' });
      const label = get().labels.find((x) => x.id === id);
      const tagged = get().tasks.filter((x) => x.labels?.includes(id));
      const ops: Op[] = [remove('labels', id)];
      for (const x of tagged) ops.push({ id: newKey(), kind: 'patch', coll: 'tasks', target: x.id, body: { labels: x.labels!.filter((l) => l !== id) } });
      if (!label) return void enqueue(...ops);
      deleted(t('itemDeleted', { name: label.name }), ops, () => [
        restore('labels', label),
        ...tagged.flatMap((was): Op[] => {
          const x = get().tasks.find((task) => task.id === currentId(was.id));
          return x ? [{ id: newKey(), kind: 'patch', coll: 'tasks', target: x.id, body: { labels: [...new Set([...(x.labels ?? []), label.id])] } }] : [];
        }),
      ]);
    },
  };
});

// Back can return to an address written before the server named the project or label.
useStore.subscribe((s) => {
  const view = mappedView(s.view, outbox.idMap);
  if (view === s.view) return;
  history.replaceState(history.state, '', hashOf(view));
  useStore.setState({ view });
});

if (import.meta.env.DEV) (window as unknown as { __ot: typeof useStore }).__ot = useStore;

/**
 * The named fields of the store, re-rendering only when one of them changes.
 * `useStore()` with no selector re-renders on every change: a toast, a sync tick, the open task.
 * Actions never change, so naming them costs nothing; a component calling sortOf() also names
 * sortPrefs, which sortOf() reads.
 */
export function useSlice<K extends keyof State>(...keys: K[]): Pick<State, K> {
  return useStore(
    useShallow((s) => {
      const out = {} as Pick<State, K>;
      for (const k of keys) out[k] = s[k];
      return out;
    }),
  );
}
