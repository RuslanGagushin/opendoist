// Link between the app and the Android home-screen widget (native code in
// android/app/src/main/java/app/opentodo/client/widget). Does nothing elsewhere.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Task } from '../api/types';
import { todayYmd } from './dates';
import { useStore } from '../store/store';

interface LaunchAction {
  action?: 'open_task' | 'quick_add' | 'open_list';
  taskId?: string;
  list?: string; // "today", "inbox", "upcoming" or "project:<id>"
}

interface WidgetPlugin {
  setData(o: { server: string; token: string; tasks: unknown[]; projects: unknown[] }): Promise<void>;
  clear(): Promise<void>;
  takePendingCompletions(): Promise<{ ids: string[] }>;
  getLaunchAction(): Promise<LaunchAction>;
  addListener(event: 'widgetAction', cb: (a: LaunchAction) => void): Promise<PluginListenerHandle>;
}

const Widget = registerPlugin<WidgetPlugin>('OpenTodoWidget');

/** Only what the widget shows, so the copy stays small. */
function slim(t: Task) {
  return {
    id: t.id,
    title: t.title,
    priority: t.priority,
    due: t.due,
    project_id: t.project_id,
    parent_id: t.parent_id,
    position: t.position,
    recurrence: t.recurrence,
    completed_at: t.completed_at,
    deleted_at: t.deleted_at,
    skipped: t.skipped ?? false,
  };
}

function handle(a: LaunchAction) {
  const s = useStore.getState();
  if (!a.action || !s.token) return;
  const list = a.list ?? 'today';
  if (a.action === 'open_task' && a.taskId) {
    s.set({ detailTaskId: a.taskId, quickAdd: { open: false } });
  } else if (a.action === 'quick_add') {
    const defaults = list.startsWith('project:')
      ? { project_id: list.slice('project:'.length) }
      : list === 'today'
        ? { due: { date: todayYmd() } }
        : {};
    s.set({ detailTaskId: null, quickAdd: { open: true, defaults } });
  } else if (a.action === 'open_list') {
    if (list.startsWith('project:')) s.go({ kind: 'project', id: list.slice('project:'.length) });
    else if (list === 'inbox' || list === 'upcoming') s.go({ kind: list });
    else s.go({ kind: 'today' });
  }
}

/** Completions made on the widget while it could not reach the server go into the app's own queue. */
async function adoptWidgetCompletions() {
  const { ids } = await Widget.takePendingCompletions();
  const s = useStore.getState();
  for (const id of ids) {
    const task = s.tasks.find((x) => x.id === id);
    if (task && !task.completed_at) await s.updateTask(id, { completed_at: Date.now() });
  }
}

export function initWidget() {
  if (Capacitor.getPlatform() !== 'android') return;

  // Keep the widget's copy current: after any change, at most once a second.
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = '';
  const push = () => {
    timer = null;
    const s = useStore.getState();
    if (!s.token || !s.server) {
      last = '';
      void Widget.clear();
      return;
    }
    // Tasks not yet on the server stay out: a checkbox on the widget needs a server id.
    const tasks = s.tasks.filter((x) => !x.id.startsWith('tmp:') && !x.completed_at).map(slim);
    const projects = s.projects
      .filter((p) => !p.id.startsWith('tmp:'))
      .map((p) => ({ id: p.id, name: p.name, color: p.color, position: p.position, archived: p.archived ?? false }));
    const payload = { server: s.server, token: s.token, tasks, projects };
    const key = JSON.stringify(payload);
    if (key === last) return;
    last = key;
    void Widget.setData(payload);
  };
  useStore.subscribe((s, prev) => {
    if (s.tasks !== prev.tasks || s.projects !== prev.projects || s.token !== prev.token) {
      if (!timer) timer = setTimeout(push, 1000);
    }
  });
  push();

  // What the widget asked for: at start, on return to the app, and while the app is open.
  const check = async () => {
    try {
      handle(await Widget.getLaunchAction());
      await adoptWidgetCompletions();
    } catch {
      // the native side is missing (an old build): nothing to do
    }
  };
  void Widget.addListener('widgetAction', handle);
  void check();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void check();
  });
}
