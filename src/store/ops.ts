// Changes as data: the outbox's ops, the server's log, and how both are laid on the lists.
// Nothing here touches the store or the network.
import { DEFAULT_COLOR } from '../lib/colors';
import type { Label, Project, Reminder, Section, SyncOp, SyncPage, Task } from '../api/types';

export type Coll = 'tasks' | 'projects' | 'sections' | 'labels' | 'reminders';
export type Item = Task | Project | Section | Label | Reminder;

export type Op =
  | { id: string; kind: 'create'; coll: Coll; tmpId: string; key: string; body: Record<string, unknown>; local: Item }
  | { id: string; kind: 'patch'; occurrence?: string; undo?: { at: number; record?: string }; coll: Coll; target: string; body: Record<string, unknown>; restore?: Item } // restore: the item as it was, when the patch takes it back from the Trash
  | { id: string; kind: 'delete'; coll: Coll; target: string; name?: string }; // name: to say which, if refused

export type Lists = { tasks: Task[]; projects: Project[]; sections: Section[]; labels: Label[]; reminders: Reminder[] };

export const byPos = <T extends { position: number; id: string }>(a: T, b: T) =>
  a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const isTmp = (id: unknown): id is string => typeof id === 'string' && id.startsWith('tmp:');

export const ID_KEYS = /^(id|target|labels|parentId|.*_id)$/;

/**
 * Replace every tmp id that has a server id, in id fields at any depth (items, op bodies, local copies).
 * What holds none comes back as the same object, so rows that did not change are not drawn again.
 */
export function resolveIds<T>(v: T, map: Record<string, string>, idField = true): T {
  if (typeof v === 'string') return (idField ? (map[v] ?? v) : v) as T;
  if (Array.isArray(v)) {
    const out = v.map((x) => resolveIds(x, map, idField));
    return out.some((x, i) => x !== v[i]) ? (out as T) : v;
  }
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    let changed = false;
    for (const [k, x] of Object.entries(v)) {
      out[k] = resolveIds(x, map, ID_KEYS.test(k));
      if (out[k] !== x) changed = true;
    }
    return changed ? (out as T) : v;
  }
  return v;
}

/**
 * A change ready to send, without references to items the server refused to create: such an id
 * means nothing to the server, which would file a task under a project that does not exist.
 * A task of a refused project goes to the Inbox. Null when nothing is left to send.
 */
export function withoutDeadRefs(op: Exclude<Op, { kind: 'delete' }>): Record<string, unknown> | null {
  const body = { ...op.body };
  const dead = Object.keys(body).filter((k) => k.endsWith('_id') && isTmp(body[k]));
  if (Array.isArray(body.labels)) body.labels = body.labels.filter((x) => !isTmp(x));
  if (!dead.length) return body;
  if (op.kind === 'create' && (op.coll === 'sections' || op.coll === 'reminders')) return null; // nothing to belong to
  for (const k of dead) delete body[k];
  if (dead.includes('project_id')) {
    delete body.section_id;
    if (op.kind === 'patch') delete body.parent_id;
  }
  return Object.keys(body).length ? body : null;
}

// Index each affected list once for a bulk change or offline replay.
export function applyOps(lists: Lists, ops: Op[]): Lists {
  const next = { ...lists };
  for (const coll of new Set(ops.map((op) => op.coll))) {
    const items = new Map<string, Item>(lists[coll].map((item) => [item.id, item]));
    for (const op of ops) {
      if (op.coll !== coll) continue;
      if (op.kind === 'create') {
        if (!items.has(op.local.id)) items.set(op.local.id, op.local);
      } else if (op.kind === 'delete') items.delete(op.target);
      else {
        const item = items.get(op.target) ?? op.restore;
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
export const ENTITY: Record<string, Coll> = { task: 'tasks', project: 'projects', section: 'sections', label: 'labels', reminder: 'reminders' };

/** A field's value before any op sets it (the server's op schema), for items first seen in the log. */
export const DEFAULTS: Record<Coll, Record<string, unknown>> = {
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
  projects: { name: '', color: DEFAULT_COLOR, position: 0, archived: false, parent_id: null, description: '', icon: null, deleted_at: null, created_at: 0 },
  sections: { name: '', project_id: '', position: 0, color: null, deleted_at: null, created_at: 0 },
  labels: { name: '', color: DEFAULT_COLOR, position: 0, deleted_at: null, created_at: 0 },
  reminders: { task_id: '', kind: 'relative', offset_minutes: null, fire_at: null, dismissed_at: null, deleted_at: null, created_at: 0 },
};

/**
 * The clock of the last value taken for each field since the last full reload. The log is in
 * arrival order, so an op that reached the server late and lost there must not win here either.
 */
export const fieldClock = new Map<string, [number, string]>();

/** Lay pulled ops on the lists. Returns the items to fetch whole: known to the log but not here (restored from the Trash). */
export function mergePulled(l: Lists, ops: SyncOp[], purged: SyncPage['purged'], pending: Op[]): { lists: Lists; missing: { coll: Coll; id: string }[] } {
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
export function uniqueById<T extends { id: string }>(xs: T[]): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => !seen.has(x.id) && (seen.add(x.id), true));
}
