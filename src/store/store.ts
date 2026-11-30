import { create } from 'zustand';
import { ApiError, OpenTodoClient, newKey } from '../api/client';
import type { Label, Project, Section, Task, User } from '../api/types';
import { t } from '../lib/i18n';

export type View =
  | { kind: 'inbox' }
  | { kind: 'today' }
  | { kind: 'upcoming' }
  | { kind: 'filters' }
  | { kind: 'completed' }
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
  labels?: string[];
  recurrence?: string | null;
  position?: number;
}

interface State {
  server: string | null;
  token: string | null;
  user: User | null;
  serverVersion: string | null;
  tasks: Task[];
  projects: Project[];
  sections: Section[];
  labels: Label[];
  loaded: boolean;
  offline: boolean;
  view: View;
  theme: Theme;
  sidebarOpen: boolean; // mobile drawer, or desktop expanded
  quickAdd: { open: boolean; defaults?: Partial<NewTask> };
  detailTaskId: string | null;
  projectDialog: ProjectDialog;
  labelDialog: LabelDialog;
  settingsOpen: boolean;
  toasts: Toast[];
  projectLayout: Record<string, 'list' | 'board'>;
  showCompleted: Record<string, boolean>;

  client(): OpenTodoClient;
  signIn(server: string, token: string): Promise<void>;
  signOut(): void;
  refresh(): Promise<void>;
  go(v: View): void;
  setTheme(t: Theme): void;
  set(p: Partial<State>): void;
  toast(text: string, action?: Toast['action']): void;
  dismissToast(id: number): void;

  addTask(f: NewTask): Promise<Task | null>;
  updateTask(id: string, patch: Partial<Task>): Promise<void>;
  toggleTask(id: string): Promise<void>;
  deleteTask(id: string): Promise<void>;

  addProject(p: { name: string; color: string; parent_id: string | null }): Promise<Project | null>;
  updateProject(id: string, patch: Partial<Project>): Promise<void>;
  deleteProject(id: string): Promise<void>;

  addSection(projectId: string, name: string): Promise<void>;
  updateSection(id: string, patch: Partial<Section>): Promise<void>;
  deleteSection(id: string): Promise<void>;

  addLabel(name: string, color: string): Promise<Label | null>;
  updateLabel(id: string, patch: Partial<Label>): Promise<void>;
  deleteLabel(id: string): Promise<void>;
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
  } catch {}
}

const session = load<{ server: string; token: string } | null>('ot.session', null);
const cache = load<{ tasks: Task[]; projects: Project[]; sections: Section[]; labels: Label[]; user: User | null } | null>(
  'ot.cache',
  null,
);
const prefs = load<{ theme?: Theme; projectLayout?: Record<string, 'list' | 'board'> }>('ot.prefs', {});

export function viewFromHash(): View {
  const h = location.hash.replace(/^#\/?/, '');
  const [kind, ...rest] = h.split('/');
  const arg = decodeURIComponent(rest.join('/'));
  switch (kind) {
    case 'inbox':
    case 'today':
    case 'upcoming':
    case 'filters':
    case 'completed':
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

// Creates still in flight: a local temp id resolves to the server id.
const pendingIds = new Map<string, Promise<string>>();
async function realId(id: string): Promise<string> {
  return pendingIds.get(id) ?? id;
}

let toastSeq = 1;
let clientCache: OpenTodoClient | null = null;

const byPos = <T extends { position: number; id: string }>(a: T, b: T) =>
  a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const useStore = create<State>((set, get) => {
  const replace = <K extends 'tasks' | 'projects' | 'sections' | 'labels'>(key: K, id: string, item: State[K][number] | null) => {
    set((s) => {
      const list = s[key] as { id: string }[];
      const next = item ? list.map((x) => (x.id === id ? item : x)) : list.filter((x) => x.id !== id);
      if (item && !list.some((x) => x.id === id)) next.push(item);
      return { [key]: next } as Partial<State>;
    });
    persist();
  };

  const persist = () => {
    const s = get();
    save('ot.cache', { tasks: s.tasks, projects: s.projects, sections: s.sections, labels: s.labels, user: s.user });
  };

  const fail = (e: unknown) => {
    const msg = e instanceof ApiError ? e.message : String(e);
    if (e instanceof ApiError && e.status === 401) {
      get().signOut();
      return;
    }
    get().toast(t('syncError', { msg }));
    get().refresh();
  };

  return {
    server: session?.server ?? null,
    token: session?.token ?? null,
    user: cache?.user ?? null,
    serverVersion: null,
    tasks: cache?.tasks ?? [],
    projects: cache?.projects ?? [],
    sections: cache?.sections ?? [],
    labels: cache?.labels ?? [],
    loaded: !!cache,
    offline: false,
    view: viewFromHash(),
    theme: prefs.theme ?? 'system',
    sidebarOpen: window.innerWidth >= 768,
    quickAdd: { open: false },
    detailTaskId: null,
    projectDialog: null,
    labelDialog: null,
    settingsOpen: false,
    toasts: [],
    projectLayout: prefs.projectLayout ?? {},
    showCompleted: {},

    client() {
      const { server, token } = get();
      if (!clientCache || clientCache.server !== server || clientCache.token !== token) {
        clientCache = new OpenTodoClient(server ?? '', token);
      }
      return clientCache;
    },

    async signIn(server, token) {
      const c = new OpenTodoClient(server, token);
      const me = await c.me();
      save('ot.session', { server, token });
      set({ server, token, user: me.user, loaded: false, tasks: [], projects: [], sections: [], labels: [] });
      await get().refresh();
    },

    signOut() {
      save('ot.session', null);
      save('ot.cache', null);
      set({ server: null, token: null, user: null, tasks: [], projects: [], sections: [], labels: [], loaded: false });
    },

    async refresh() {
      if (!get().token) return;
      const c = get().client();
      try {
        const [tasks, projects, sections, labels, health] = await Promise.all([
          c.tasks(),
          c.projects(),
          c.sections(),
          c.labels(),
          c.health().catch(() => null),
        ]);
        // Keep optimistic rows that the server has not answered yet.
        const temps = get().tasks.filter((x) => x.id.startsWith('tmp:'));
        set({
          tasks: [...tasks.filter((x) => !x.deleted_at), ...temps],
          projects: projects.filter((x) => !x.deleted_at),
          sections: sections.filter((x) => !x.deleted_at),
          labels: labels.filter((x) => !x.deleted_at),
          loaded: true,
          offline: false,
          serverVersion: health?.version ?? null,
        });
        persist();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return get().signOut();
        set({ offline: true, loaded: true });
      }
    },

    go(v) {
      if (location.hash !== hashOf(v)) history.pushState(null, '', hashOf(v));
      set({ view: v, sidebarOpen: window.innerWidth >= 768 ? get().sidebarOpen : false });
    },

    setTheme(theme) {
      set({ theme });
      save('ot.prefs', { ...load('ot.prefs', {}), theme });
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
      for (const k of ['description', 'project_id', 'section_id', 'parent_id', 'priority', 'due', 'deadline', 'labels', 'recurrence', 'position'] as const) {
        if (f[k] !== undefined && f[k] !== null && !(Array.isArray(f[k]) && !(f[k] as unknown[]).length)) body[k] = f[k];
      }
      const optimistic: Task = {
        id: tmpId,
        title: f.title,
        description: f.description ?? '',
        project_id: f.project_id ?? null,
        section_id: f.section_id ?? null,
        parent_id: f.parent_id ?? null,
        priority: f.priority ?? 4,
        due: f.due ?? null,
        deadline: f.deadline ?? null,
        labels: f.labels ?? [],
        recurrence: f.recurrence ?? null,
        position: f.position ?? now,
        completed_at: null,
        deleted_at: null,
        created_at: now,
      };
      set((s) => ({ tasks: [...s.tasks, optimistic] }));
      const p = (async () => {
        if (body.parent_id) body.parent_id = await realId(body.parent_id as string);
        const task = await get().client().create<Task>('tasks', body, key);
        return task;
      })();
      pendingIds.set(
        tmpId,
        p.then((x) => x.id),
      );
      try {
        const task = await p;
        set((s) => ({ tasks: s.tasks.map((x) => (x.id === tmpId ? task : x)) }));
        persist();
        return task;
      } catch (e) {
        set((s) => ({ tasks: s.tasks.filter((x) => x.id !== tmpId) }));
        fail(e);
        return null;
      } finally {
        setTimeout(() => pendingIds.delete(tmpId), 10_000);
      }
    },

    async updateTask(id, patch) {
      const before = get().tasks.find((x) => x.id === id);
      if (!before) return;
      set((s) => ({ tasks: s.tasks.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
      try {
        const rid = await realId(id);
        const task = await get().client().patch<Task>('tasks', rid, patch);
        replace('tasks', id === rid ? id : rid, task);
        if (id !== rid) set((s) => ({ tasks: s.tasks.filter((x) => x.id !== id) }));
      } catch (e) {
        replace('tasks', id, before);
        fail(e);
      }
    },

    async toggleTask(id) {
      const task = get().tasks.find((x) => x.id === id);
      if (!task) return;
      if (task.completed_at) {
        await get().updateTask(id, { completed_at: null });
        return;
      }
      const now = Date.now();
      const all = get().tasks;
      // Completing a parent completes its open sub-tasks too, as the app does.
      const descendants: Task[] = [];
      const walk = (pid: string) => {
        for (const c of all) if (c.parent_id === pid && !c.completed_at) (descendants.push(c), walk(c.id));
      };
      if (!task.recurrence) walk(id);
      const oldDue = task.due;
      await get().updateTask(id, { completed_at: now });
      await Promise.all(descendants.map((d) => get().updateTask(d.id, { completed_at: now })));
      if (task.recurrence) get().refresh();
      get().toast(t('taskCompleted'), {
        label: t('undo'),
        run: async () => {
          if (task.recurrence) {
            await get().updateTask(id, { due: oldDue });
            await get().refresh();
            const rec = get().tasks.find(
              (x) => x.series_id === id && x.occurrence_date === oldDue?.date && x.completed_at,
            );
            if (rec) {
              await get().client().remove('tasks', rec.id).catch(() => {});
              set((s) => ({ tasks: s.tasks.filter((x) => x.id !== rec.id) }));
            }
          } else {
            await get().updateTask(id, { completed_at: null });
            await Promise.all(descendants.map((d) => get().updateTask(d.id, { completed_at: null })));
          }
        },
      });
    },

    async deleteTask(id) {
      const all = get().tasks;
      const ids = new Set([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const x of all) if (x.parent_id && ids.has(x.parent_id) && !ids.has(x.id)) (ids.add(x.id), (grew = true));
      }
      set((s) => ({
        tasks: s.tasks.filter((x) => !ids.has(x.id)),
        detailTaskId: s.detailTaskId && ids.has(s.detailTaskId) ? null : s.detailTaskId,
      }));
      persist();
      try {
        for (const x of ids) await get().client().remove('tasks', await realId(x));
      } catch (e) {
        fail(e);
      }
    },

    // ---- projects ----------------------------------------------------------

    async addProject(p) {
      try {
        const body: Record<string, unknown> = { name: p.name, color: p.color };
        if (p.parent_id) body.parent_id = p.parent_id;
        const proj = await get().client().create<Project>('projects', body, newKey());
        replace('projects', proj.id, proj);
        return proj;
      } catch (e) {
        fail(e);
        return null;
      }
    },

    async updateProject(id, patch) {
      const before = get().projects.find((x) => x.id === id);
      if (!before) return;
      replace('projects', id, { ...before, ...patch });
      try {
        const p = await get().client().patch<Project>('projects', id, patch);
        replace('projects', id, p);
        if ('archived' in patch) get().refresh();
      } catch (e) {
        replace('projects', id, before);
        fail(e);
      }
    },

    async deleteProject(id) {
      const s = get();
      const ids = new Set([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const p of s.projects) if (p.parent_id && ids.has(p.parent_id) && !ids.has(p.id)) (ids.add(p.id), (grew = true));
      }
      const doomed = s.tasks.filter((x) => x.project_id && ids.has(x.project_id) && !x.completed_at);
      set({
        projects: s.projects.filter((p) => !ids.has(p.id)),
        tasks: s.tasks.filter((x) => !(x.project_id && ids.has(x.project_id))),
      });
      if (s.view.kind === 'project' && ids.has(s.view.id)) get().go({ kind: 'inbox' });
      persist();
      try {
        const c = get().client();
        for (const x of doomed) await c.remove('tasks', x.id);
        for (const p of [...ids].reverse()) await c.remove('projects', p);
      } catch (e) {
        fail(e);
      }
    },

    // ---- sections ----------------------------------------------------------

    async addSection(projectId, name) {
      try {
        const sec = await get().client().create<Section>('sections', { name, project_id: projectId }, newKey());
        replace('sections', sec.id, sec);
      } catch (e) {
        fail(e);
      }
    },
    async updateSection(id, patch) {
      const before = get().sections.find((x) => x.id === id);
      if (!before) return;
      replace('sections', id, { ...before, ...patch });
      try {
        replace('sections', id, await get().client().patch<Section>('sections', id, patch));
      } catch (e) {
        replace('sections', id, before);
        fail(e);
      }
    },
    async deleteSection(id) {
      const doomed = get().tasks.filter((x) => x.section_id === id && !x.completed_at);
      set((s) => ({ sections: s.sections.filter((x) => x.id !== id), tasks: s.tasks.filter((x) => x.section_id !== id) }));
      try {
        const c = get().client();
        for (const x of doomed) await c.remove('tasks', x.id);
        await c.remove('sections', id);
      } catch (e) {
        fail(e);
      }
    },

    // ---- labels ------------------------------------------------------------

    async addLabel(name, color) {
      try {
        const l = await get().client().create<Label>('labels', { name, color }, newKey());
        replace('labels', l.id, l);
        return l;
      } catch (e) {
        fail(e);
        return null;
      }
    },
    async updateLabel(id, patch) {
      const before = get().labels.find((x) => x.id === id);
      if (!before) return;
      replace('labels', id, { ...before, ...patch });
      try {
        replace('labels', id, await get().client().patch<Label>('labels', id, patch));
      } catch (e) {
        replace('labels', id, before);
        fail(e);
      }
    },
    async deleteLabel(id) {
      const carriers = get().tasks.filter((x) => x.labels?.includes(id));
      set((s) => ({
        labels: s.labels.filter((x) => x.id !== id),
        tasks: s.tasks.map((x) => (x.labels?.includes(id) ? { ...x, labels: x.labels.filter((l) => l !== id) } : x)),
      }));
      if (get().view.kind === 'label') get().go({ kind: 'filters' });
      try {
        const c = get().client();
        await c.remove('labels', id);
        // The app also removes the id from every task that carries it.
        for (const x of carriers) await c.patch('tasks', x.id, { labels: x.labels.filter((l) => l !== id) });
      } catch (e) {
        fail(e);
      }
    },
  };
});

export { byPos };

// ---- selectors -----------------------------------------------------------

export function openTasks(tasks: Task[]): Task[] {
  return tasks.filter((x) => !x.completed_at && !x.deleted_at && !x.skipped);
}

/** Top-level tasks of a list: those whose parent is not itself in the visible set. */
export function roots(list: Task[], all: Task[]): Task[] {
  const open = new Set(openTasks(all).map((x) => x.id));
  return list.filter((x) => !x.parent_id || !open.has(x.parent_id));
}

export function childrenOf(id: string, all: Task[]): Task[] {
  return all.filter((x) => x.parent_id === id && !x.deleted_at).sort(byPos);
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
