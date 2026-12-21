import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { ApiError, OpenDoistClient, newKey } from '../api/client';
import type { Label, Project, Reminder, Section, SyncOp, SyncPage, Task, User } from '../api/types';
import { t, tn } from '../lib/i18n';
import { DEFAULT_SORT, type SortPref } from '../lib/sort';

export type View =
  | { kind: 'inbox' }
  | { kind: 'today' }
  | { kind: 'upcoming' }
  | { kind: 'calendar' }
  | { kind: 'filters' }
  | { kind: 'completed' }
  | { kind: 'browse' }
  | { kind: 'search'; q: string }
  | { kind: 'project'; id: string }
  | { kind: 'label'; id: string };

export type Theme = 'system' | 'light' | 'dark';

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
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

type Coll = 'tasks' | 'projects' | 'sections' | 'labels' | 'reminders';
type Item = Task | Project | Section | Label | Reminder;

export type Op =
  | { id: string; kind: 'create'; coll: Coll; tmpId: string; key: string; body: Record<string, unknown>; local: Item }
  | { id: string; kind: 'patch'; occurrence?: string; undo?: { at: number; record?: string }; coll: Coll; target: string; body: Record<string, unknown> }
  | { id: string; kind: 'delete'; coll: Coll; target: string };

interface Outbox {
  server: string | null;
  userId: string | null;
  ops: Op[];
  idMap: Record<string, string>;
}

type Lists = Pick<State, Coll>;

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
  syncedAt: number | null; // when the server last confirmed a change or sent its data
  live: boolean; // the server's live channel is open: changes elsewhere arrive at once
  view: View;
  theme: Theme;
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
  go(v: View): void;
  setTheme(t: Theme): void;
  setCharacterShortcuts(enabled: boolean): void;
  set(p: Partial<State>): void;
  toast(text: string, action?: Toast['action']): void;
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

const session = load<{ server: string; token: string } | null>('ot.session', null);
const cache = load<{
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
} | null>('ot.cache', null);
const prefs = load<{
  theme?: Theme;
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

export function viewFromHash(): View {
  const h = location.hash.replace(/^#\/?/, '');
  // A phone opens at its first tab, Inbox; a wide window at Today.
  const home: View = { kind: window.innerWidth < 768 ? 'inbox' : 'today' };
  if (!h) return home;
  const [kind, ...rest] = h.split('/');
  let arg: string;
  try {
    arg = decodeURIComponent(rest.join('/'));
  } catch {
    return { kind: 'today' };
  }
  switch (kind) {
    case 'inbox':
    case 'today':
    case 'upcoming':
    case 'calendar':
    case 'filters':
    case 'completed':
    case 'browse':
      return { kind };
    case 'project':
    case 'label':
      if (arg) return { kind, id: arg };
      break;
    case 'search':
      return { kind: 'search', q: arg };
  }
  return { kind: 'today' };
}

function hashOf(v: View): string {
  if (v.kind === 'project' || v.kind === 'label') return `#/${v.kind}/${encodeURIComponent(v.id)}`;
  if (v.kind === 'search') return `#/search/${encodeURIComponent(v.q)}`;
  return `#/${v.kind}`;
}

let toastSeq = 1;
/** A full reload at least this often, even while pulls keep the lists up to date. */
const FULL_EVERY = 30 * 60_000;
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

const byPos = <T extends { position: number; id: string }>(a: T, b: T) =>
  a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const isTmp = (id: unknown): id is string => typeof id === 'string' && id.startsWith('tmp:');

export function currentId(id: string): string {
  return outbox.idMap[id] ?? id;
}

const ID_KEYS = /^(id|target|labels|parentId|.*_id)$/;

/** Replace every tmp id that has a server id, in id fields at any depth (items, op bodies, local copies). */
function resolveIds<T>(v: T, map: Record<string, string>, idField = true): T {
  if (typeof v === 'string') return (idField ? (map[v] ?? v) : v) as T;
  if (Array.isArray(v)) return v.map((x) => resolveIds(x, map, idField)) as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = resolveIds(x, map, ID_KEYS.test(k));
    return out as T;
  }
  return v;
}

// All queued references are rewritten on creation. Only live Undo callbacks need old IDs.
outbox.ops = outbox.ops.map((op) => resolveIds(op, outbox.idMap));
outbox.idMap = {};

// Index each affected list once for a bulk change or offline replay.
function applyOps(lists: Lists, ops: Op[]): Lists {
  const next = { ...lists };
  for (const coll of new Set(ops.map((op) => op.coll))) {
    const items = new Map<string, Item>(lists[coll].map((item) => [item.id, item]));
    for (const op of ops) {
      if (op.coll !== coll) continue;
      if (op.kind === 'create') {
        if (!items.has(op.local.id)) items.set(op.local.id, op.local);
      } else if (op.kind === 'delete') items.delete(op.target);
      else {
        const item = items.get(op.target);
        if (item) items.set(op.target, { ...item, ...op.body });
      }
    }
    Object.assign(next, { [coll]: [...items.values()] });
  }
  return next;
}

// ---- incremental pull ------------------------------------------------------
//
// Changes made elsewhere are read from the server's op log (POST /api/v1/sync) after the
// cursor saved with the cache: one op per changed field. They are laid on the local lists,
// and then the outbox is laid on top again, exactly as after a full reload. Writes still go
// through REST; the log only replaces downloading every list again.

/** Where this client keeps each op entity; entities it does not show are skipped. */
const ENTITY: Record<string, Coll> = { task: 'tasks', project: 'projects', section: 'sections', label: 'labels', reminder: 'reminders' };

/** A field's value before any op sets it (the server's op schema), for items first seen in the log. */
const DEFAULTS: Record<Coll, Record<string, unknown>> = {
  tasks: {
    title: '',
    description: '',
    project_id: null,
    section_id: null,
    parent_id: null,
    priority: 4,
    due: null,
    deadline: null,
    labels: [],
    recurrence: null,
    position: 0,
    completed_at: null,
    deleted_at: null,
    created_at: 0,
  },
  projects: { name: '', color: '#64748b', position: 0, archived: false, parent_id: null, description: '', icon: null, deleted_at: null, created_at: 0 },
  sections: { name: '', project_id: '', position: 0, color: null, deleted_at: null, created_at: 0 },
  labels: { name: '', color: '#64748b', position: 0, deleted_at: null, created_at: 0 },
  reminders: { task_id: '', kind: 'relative', offset_minutes: null, fire_at: null, dismissed_at: null, deleted_at: null, created_at: 0 },
};

/**
 * The clock of the last value taken for each field since the last full reload. The log is in
 * arrival order, so an op that reached the server late and lost there must not win here either.
 */
const fieldClock = new Map<string, [number, string]>();

/** Lay pulled ops on the lists. Returns the items to fetch whole: known to the log but not here (restored from the Trash). */
function mergePulled(l: Lists, ops: SyncOp[], purged: SyncPage['purged'], pending: Op[]): { lists: Lists; missing: { coll: Coll; id: string }[] } {
  const changes = new Map<string, { coll: Coll; id: string; fields: Record<string, unknown> }>();
  for (const op of ops) {
    const coll = ENTITY[op.entity];
    // Dotted fields (custom fields, note appends) are not part of the REST shapes this client keeps.
    if (!coll || op.field.includes('.')) continue;
    const k = `${op.entity}:${op.entityId}:${op.field}`;
    const prev = fieldClock.get(k);
    if (prev && (op.ts < prev[0] || (op.ts === prev[0] && op.device <= prev[1]))) continue;
    fieldClock.set(k, [op.ts, op.device]);
    const key = coll + ':' + op.entityId;
    const c = changes.get(key) ?? { coll, id: op.entityId, fields: {} };
    c.fields[op.field] = op.value;
    changes.set(key, c);
  }
  const missing: { coll: Coll; id: string }[] = [];
  const out = { ...l } as Record<Coll, Item[]>;
  const indexes = new Map<Coll, Map<string, Item>>();
  const itemsFor = (coll: Coll) => {
    let items = indexes.get(coll);
    if (!items) {
      items = new Map(out[coll].map((item) => [item.id, item]));
      indexes.set(coll, items);
    }
    return items;
  };
  const touched = new Set<string>();
  for (const { coll, id, fields } of changes.values()) {
    const items = itemsFor(coll);
    const existing = items.get(id);
    if (!existing && !('created_at' in fields)) {
      if (!fields.deleted_at) missing.push({ coll, id });
      continue;
    }
    const item = { ...(existing ?? DEFAULTS[coll]), ...fields, id } as Item;
    if (item.deleted_at) items.delete(id);
    else items.set(id, item);
    touched.add(coll + ':' + id);
  }
  for (const p of purged ?? []) {
    const coll = ENTITY[p.entity];
    if (!coll) continue;
    itemsFor(coll).delete(p.entityId);
    touched.add(coll + ':' + p.entityId);
  }
  for (const [coll, items] of indexes) out[coll] = [...items.values()];
  // Changes still waiting on this device stay on top of what arrived.
  const waiting = pending.filter((op) => op.kind !== 'create' && touched.has(op.coll + ':' + op.target));
  return { lists: applyOps(out as Lists, waiting), missing };
}

/** Keep the first item of each id (a pull can bring in a new item before its create's answer maps the tmp id). */
function uniqueById<T extends { id: string }>(xs: T[]): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => !seen.has(x.id) && (seen.add(x.id), true));
}

function retryable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  return e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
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
      set((s) => ({ toasts: [...s.toasts, { id: -1, text: t('storageFull') }] }));
    }
    if (ok && unsaved) get().dismissToast(-1);
    unsaved = !ok;
    return ok;
  };

  const persist = () => {
    if (unsaved) return;
    const s = get();
    save('ot.cache', {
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
    });
  };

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
    set({ ...next, ...queued() });
    persist();
    void get().flush();
    return saved;
  };

  const remove = (coll: Coll, target: string): Op => ({ id: newKey(), kind: 'delete', coll, target });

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
    const ids = outbox.idMap;
    ids[tmpId] = realId;
    setTimeout(() => delete ids[tmpId], 6000);
    const m = { [tmpId]: realId };
    outbox.ops = outbox.ops.map((op) => resolveIds(op, m));
    const s = get();
    const fix = <T extends { id: string }>(xs: T[]) => uniqueById(xs.map((x) => resolveIds(x, m)));
    const view = s.view.kind === 'project' || s.view.kind === 'label' ? { ...s.view, id: m[s.view.id] ?? s.view.id } : s.view;
    if (view !== s.view) history.replaceState(null, '', hashOf(view));
    set({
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

  const send = async (op: Op, session: number) => {
    const c = get().client();
    if (op.kind === 'create') {
      const body = resolveIds(op.body, outbox.idMap);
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
              if (!(e instanceof ApiError && e.status === 404)) throw e;
            });
            if (session !== epoch) return;
            set({ tasks: get().tasks.filter((x) => x.id !== record) });
          }
        }
        const item = await c.patch<Item>(op.coll, target, resolveIds(op.body, outbox.idMap));
        if (session === epoch) reconcile(op.coll, item, op.id);
      } catch (e) {
        if (op.undo?.record && session === epoch && !retryable(e) && e instanceof ApiError && e.status !== 401) {
          await c.patch('tasks', op.undo.record, { deleted_at: null }).catch(() => {});
        }
        if (e instanceof ApiError && e.status === 404) return; // deleted elsewhere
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
        if (e instanceof ApiError && e.status === 401) throw e;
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
      if (e instanceof ApiError && e.status === 401) return get().signOut();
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
      if (e instanceof ApiError && e.status === 401) return get().signOut();
      if (missing.length) forgetLog();
      if (onStartup) return fullLoad();
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) return fullLoad();
      set({ offline: true });
    }
  };

  const resetSession = () => {
    epoch++;
    forgetLog();
    refusals = refreshed = 0;
    chain = Promise.resolve();
    pullQueued = flushing = null;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    backoff = 0;
    set({
      selected: new Set(), toasts: [], detailTaskId: null, quickAdd: { open: false },
      projectDialog: null, labelDialog: null, bulkPop: null, serverVersion: null,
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
        if (e instanceof ApiError && e.status === 401) {
          get().signOut();
          return;
        }
        if (retryable(e)) {
          // Unreachable or failing (5xx, 429, 408): either way changes wait on this device.
          set({ offline: true });
          persist();
          backoff = Math.min(backoff ? backoff * 2 : 5_000, 60_000);
          retryTimer = setTimeout(() => void get().flush(), backoff * (0.75 + Math.random() / 2));
          return;
        }
        fail(e); // a final answer: drop the op and take the server's state
        refusals++; // until a full reload succeeds, through retries too
      }
      if (session !== epoch) return;
      writes++;
      outbox.ops.shift();
      saveOutbox();
      backoff = 0;
      set({ ...queued(), offline: false, syncedAt: Date.now() });
      // Batched edits are already cached. Checkpoint new IDs and server-generated dates immediately.
      if (!outbox.ops.length || op.kind === 'create' || (op.kind === 'patch' && op.occurrence)) persist();
    }
    if (refusals > refreshed) void get().refresh();
  };

  const complete = (ids: string[], bulk: boolean, quiet = false) => {
    const session = epoch;
    const all = get().tasks;
    const byId = new Map(all.map((task) => [task.id, task]));
    const chosen = new Set(ids.filter((id) => byId.has(id) && !byId.get(id)!.completed_at));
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
    if (!quiet) get().toast(bulk ? tn('tasksCompleted', count) : t('taskCompleted'), { label: t('undo'), run: undo });
    return undo;
  };

  const fail = (e: unknown) => {
    const msg = e instanceof ApiError ? e.message : String(e);
    get().toast(t('syncError', { msg }));
  };

  return {
    server: session?.server ?? null,
    token: session?.token ?? null,
    user: cache?.user ?? null,
    keepOpenSubtasks: cache?.keepOpenSubtasks ?? false,
    serverVersion: null,
    tasks: cache?.tasks ?? [],
    projects: cache?.projects ?? [],
    sections: cache?.sections ?? [],
    labels: cache?.labels ?? [],
    reminders: cache?.reminders ?? [],
    loaded: !!cache,
    offline: false,
    ...queued(),
    syncedAt: cache?.syncedAt ?? null,
    live: false,
    view: viewFromHash(),
    theme: prefs.theme ?? 'system',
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
      save('ot.cache', null);
      // Changes made before a sign-out are kept only for the same account on the same server.
      if (outbox.server !== server || outbox.userId !== me.user.id) {
        outbox.server = server;
        outbox.userId = me.user.id;
        outbox.ops = [];
        outbox.idMap = {};
        if (!saveOutbox()) {
          save('ot.session', null);
          throw new Error(t('storageFull'));
        }
      }
      if (!save('ot.session', { server, token })) throw new Error(t('storageFull'));
      set({ server, token, user: me.user, keepOpenSubtasks: !!me.keep_open_subtasks, loaded: false, tasks: [], projects: [], sections: [], labels: [], reminders: [], ...queued() });
      await get().refresh();
    },

    signOut() {
      save('ot.session', null);
      save('ot.cache', null);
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
        history.pushState({ otDepth: navDepth() + 1 }, '', hashOf(v));
      }
      set({ view: v, detailTaskId: null, selected: new Set(), sidebarOpen: window.innerWidth >= 768 ? get().sidebarOpen : false });
    },

    setTheme(theme) {
      set({ theme });
      save('ot.prefs', { ...load('ot.prefs', {}), theme });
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
      setTimeout(() => get().dismissToast(id), 6000);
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
      complete(ids, true);
      set({ selected: new Set() });
    },

    async toggleTask(id, quiet = false) {
      const task = get().tasks.find((x) => x.id === id);
      if (!task) return;
      if (task.completed_at) {
        await get().updateTask(id, { completed_at: null });
        return;
      }
      return complete([id], false, quiet);
    },

    async duplicateTask(id, due) {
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
      const ids = new Set(Array.isArray(id) ? id : [id]);
      for (const parent of ids) for (const x of all) if (x.parent_id === parent) ids.add(x.id);
      const detail = get().detailTaskId;
      if (detail && ids.has(detail)) set({ detailTaskId: null });
      enqueue(...[...ids].reverse().map((x) => remove('tasks', x)));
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
      if (!get().projects.some((x) => x.id === id)) return;
      enqueue({ id: newKey(), kind: 'patch', coll: 'projects', target: id, body: patch });
    },

    async archiveProject(id, archived) {
      const p = get().projects.find((x) => x.id === id);
      if (!p) return;
      await get().updateProject(id, { archived });
      if (archived) get().toast(t('projectArchived'), { label: t('undo'), run: () => void get().archiveProject(currentId(id), false) });
    },

    async deleteProject(id) {
      const s = get();
      const ids = [id];
      for (let i = 0; i < ids.length; i++) for (const p of s.projects) if (p.parent_id === ids[i] && !ids.includes(p.id)) ids.push(p.id);
      if (s.view.kind === 'project' && ids.includes(s.view.id)) get().go({ kind: 'inbox' });
      const open = s.tasks.filter((x) => x.project_id && ids.includes(x.project_id) && !x.completed_at);
      enqueue(...open.map((x) => remove('tasks', x.id)), ...ids.reverse().map((x) => remove('projects', x)));
      // Completed tasks of the project go with it on the server; hide them here too.
      set((st) => ({ tasks: st.tasks.filter((x) => !(x.project_id && ids.includes(x.project_id))) }));
      persist();
    },

    // ---- sections ----------------------------------------------------------

    async addSection(projectId, name) {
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
      if (!get().sections.some((x) => x.id === id)) return;
      enqueue({ id: newKey(), kind: 'patch', coll: 'sections', target: id, body: patch });
    },
    async deleteSection(id) {
      const open = get().tasks.filter((x) => x.section_id === id && !x.completed_at);
      enqueue(...open.map((x) => remove('tasks', x.id)), remove('sections', id));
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
      enqueue({ id: newKey(), kind: 'delete', coll: 'reminders', target: id });
    },

    async deleteLabel(id) {
      if (get().view.kind === 'label') get().go({ kind: 'filters' });
      const ops: Op[] = [remove('labels', id)];
      for (const x of get().tasks)
        if (x.labels?.includes(id)) ops.push({ id: newKey(), kind: 'patch', coll: 'tasks', target: x.id, body: { labels: x.labels.filter((l) => l !== id) } });
      enqueue(...ops);
    },
  };
});

export { byPos };

/** How many in-app screens can be gone back through (entries this app pushed). */
export function navDepth(): number {
  const d = (history.state as { otDepth?: number } | null)?.otDepth;
  return typeof d === 'number' ? d : 0;
}

// ---- selectors -----------------------------------------------------------

export function openTasks(tasks: Task[]): Task[] {
  return tasks.filter((x) => !x.completed_at && !x.deleted_at && !x.skipped);
}

/** Open tasks that lists show: those of archived projects stay out of Today, Upcoming and labels. */
export function liveTasks(tasks: Task[], projects: Project[]): Task[] {
  const archived = new Set(projects.filter((p) => p.archived).map((p) => p.id));
  const open = openTasks(tasks);
  return archived.size ? open.filter((x) => !x.project_id || !archived.has(x.project_id)) : open;
}

/** Away applies to each scheduled task independently of its parent's dates. */
export function awayTasks(tasks: Task[], projects: Project[], from: string, until: string) {
  return liveTasks(tasks, projects).filter((x) => x.due && x.due.date >= from && x.due.date <= until);
}

/** The tasks the Today view lists (overdue and today, top level): its count everywhere. */
export function todayCount(tasks: Task[], projects: Project[], today: string): number {
  return roots(liveTasks(tasks, projects).filter((x) => x.due && x.due.date <= today), tasks).length;
}

/** Top-level tasks of a list: those whose parent is not itself in the visible set. */
export function roots(list: Task[], all: Task[]): Task[] {
  const open = new Set(openTasks(all).map((x) => x.id));
  return list.filter((x) => !x.parent_id || !open.has(x.parent_id));
}

// Sub-tasks by parent, built once per tasks array (the store replaces the array on every change)
// instead of filtering every task for every row: that was O(rows × tasks) per render.
const childCache = new WeakMap<Task[], Map<string, Task[]>>();
const NO_TASKS: Task[] = [];

function childIndex(all: Task[]): Map<string, Task[]> {
  let m = childCache.get(all);
  if (!m) {
    m = new Map();
    for (const x of all) {
      if (!x.parent_id || x.deleted_at) continue;
      const list = m.get(x.parent_id);
      if (list) list.push(x);
      else m.set(x.parent_id, [x]);
    }
    for (const list of m.values()) list.sort(byPos);
    childCache.set(all, m);
  }
  return m;
}

/** Sub-tasks of a task in manual order. The array is shared: do not mutate it. */
export function childrenOf(id: string, all: Task[]): Task[] {
  return childIndex(all).get(id) ?? NO_TASKS;
}

export function projectPath(projects: Project[], id: string | null): Project[] {
  const out: Project[] = [];
  let cur = projects.find((p) => p.id === id);
  while (cur && out.length < 20) {
    out.unshift(cur);
    cur = cur.parent_id ? projects.find((p) => p.id === cur!.parent_id) : undefined;
  }
  return out;
}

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
