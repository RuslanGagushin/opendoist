// Link between the app and the Android home-screen widget (native code in
// src-tauri/gen/android/app/src/main/java/app/opendoist/client/widget). Does nothing elsewhere.
import { onBackButtonPress } from '@tauri-apps/api/app';
import { addPluginListener, invoke } from '@tauri-apps/api/core';
import type { Task } from '../api/types';
import { todayYmd } from './dates';
import { fireAt, upcomingReminders } from './reminders';
import { useLayout } from '../store/layout';
import { useStore } from '../store/store';
import { handleBack } from './back';

interface LaunchAction {
  action?: 'open_task' | 'quick_add' | 'open_list';
  taskId?: string;
  list?: string; // "today", "inbox", "upcoming" or "project:<id>"
}

interface WidgetPlugin {
  setData(o: { server: string; token: string; keepOpenSubtasks: boolean; autoMinutes: number; pendingTasks: string[]; tasks: unknown[]; projects: unknown[]; reminders: unknown[] }): Promise<void>;
  notificationStatus(): Promise<{ notifications: 'granted' | 'denied' | 'prompt'; exactAlarms: boolean }>;
  requestNotifications(): Promise<{ notifications: 'granted' | 'denied' | 'prompt' }>;
  openExactAlarmSettings(): Promise<void>;
  clear(): Promise<void>;
  claimPendingCompletions(o: { token: string }): Promise<{ items: { id: string; date?: string }[] }>;
  finishCompletion(o: { token: string; id: string; saved: boolean }): Promise<void>;
  getLaunchAction(): Promise<LaunchAction>;
  setSystemBars(o: { dark: boolean; color: string }): Promise<void>;
  exitApp(): Promise<void>;
}

/** A command of OpenDoistPlugin.java; its name there is in camel case. */
const java = <T>(command: string) => (args?: object) => invoke<T>('plugin:opendoist|' + command, { ...args });

const Widget: WidgetPlugin = {
  setData: java('set_data'),
  notificationStatus: java('notification_status'),
  requestNotifications: java('request_notifications'),
  openExactAlarmSettings: java('open_exact_alarm_settings'),
  clear: java('clear'),
  claimPendingCompletions: java('claim_pending_completions'),
  finishCompletion: java('finish_completion'),
  getLaunchAction: java('get_launch_action'),
  setSystemBars: java('set_system_bars'),
  exitApp: java('exit_app'),
};

const onAndroid = () => window.otNative?.platform === 'android';

/** Android: the app is on screen again; its WebView does not reliably say so itself. Returns the way to stop. */
export function onAppResume(cb: () => void): () => void {
  if (!onAndroid()) return () => {};
  const listener = addPluginListener('opendoist', 'resume', cb);
  return () => void listener.then((l) => l.unregister()).catch(() => {});
}

/** Only what the widget shows, so the copy stays small. */
function slim(t: Task) {
  return {
    id: t.id,
    title: t.title,
    priority: t.priority,
    due: t.due,
    deadline: t.deadline,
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

/** Status and navigation bar colours that match the app's theme (Android only). */
export function setSystemBars(dark: boolean, color: string) {
  if (!onAndroid()) return;
  void Widget.setSystemBars({ dark, color }).catch(() => {});
}

/** Completions made on the widget while it could not reach the server go into the app's own queue. */
export async function adoptWidgetCompletions(widget: Pick<WidgetPlugin, 'claimPendingCompletions' | 'finishCompletion'>) {
  const { token } = useStore.getState();
  if (!token) return;
  const { items } = await widget.claimPendingCompletions({ token });
  await Promise.all(items.map(async ({ id, date }) => {
    let saved = false;
    try {
      const s = useStore.getState();
      const task = s.tasks.find((x) => x.id === id);
      if (s.token !== token || !task || (date && (!task.recurrence || date !== task.due?.date))) return;
      if (task.completed_at) saved = !s.pendingTasks.has(id);
      else saved = s.updateTasks([{ id, patch: { completed_at: Date.now() } }]);
    } finally {
      await widget.finishCompletion({ token, id, saved });
    }
  }));
}

let askedPermission = false;

/** For the Settings dialog on Android. */
export const androidNotifications = {
  available: onAndroid,
  status: () => Widget.notificationStatus(),
  request: () => Widget.requestNotifications(),
  openExactAlarmSettings: () => Widget.openExactAlarmSettings(),
};

export function initWidget() {
  if (!onAndroid()) return;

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
    // Native alarms need unsynced tasks too. The widget hides their checkboxes.
    const tasks = s.tasks.filter((x) => !x.completed_at).map(slim);
    const autoMinutes = useLayout.getState().autoReminder;
    const projects = s.projects
      .filter((p) => !p.id.startsWith('tmp:'))
      .map((p) => ({ id: p.id, name: p.name, color: p.color, position: p.position, archived: p.archived ?? false }));
    // Reminders with their firing time worked out here (from the task's date, in this
    // device's zone); the phone sets an alarm for each one due in the coming week.
    const byId = new Map(s.tasks.map((t) => [t.id, t]));
    const reminders = s.reminders
      .filter((r) => !r.deleted_at)
      .map((r) => ({
        id: r.id,
        task_id: r.task_id,
        kind: r.kind,
        offset_minutes: r.offset_minutes,
        fire_at: fireAt(r, byId.get(r.task_id)),
        dismissed_at: r.dismissed_at,
      }));
    const payload = { server: s.server, token: s.token, keepOpenSubtasks: s.keepOpenSubtasks, autoMinutes, pendingTasks: [...s.pendingTasks], tasks, projects, reminders };
    // Android 13+ asks before an app may notify: ask once there is a reminder to deliver.
    if (!askedPermission && upcomingReminders(s.reminders, s.tasks, 7, autoMinutes).length) {
      askedPermission = true;
      void Widget.requestNotifications().catch(() => {});
    }
    const key = JSON.stringify(payload);
    if (key === last) return;
    last = key;
    void Widget.setData(payload).catch(() => {
      if (last === key) last = '';
    });
  };
  useLayout.subscribe((s, prev) => {
    if (s.autoReminder !== prev.autoReminder) push();
  });
  useStore.subscribe((s, prev) => {
    if (s.loaded && !prev.loaded) void adoptWidgetCompletions(Widget).catch(() => {});
    if (s.token !== prev.token) {
      if (prev.token && s.token) void Widget.clear();
      push();
    } else if (s.tasks !== prev.tasks || s.projects !== prev.projects || s.reminders !== prev.reminders || s.pending !== prev.pending || s.keepOpenSubtasks !== prev.keepOpenSubtasks) {
      if (!timer) timer = setTimeout(push, 250);
    }
  });
  push();

  // The widget reloads on its own and may know a task, or a repeating task's date, that this
  // copy does not have yet: what could not be taken over at once is tried again after a pull.
  const adopt = () => adoptWidgetCompletions(Widget).catch(() => {});
  const catchUp = async (onStartup = false) => {
    void adopt();
    await useStore.getState().pull({ onStartup });
    await adopt();
  };

  // What the widget asked for: at start, on return to the app, and while the app is open.
  const check = async () => {
    try {
      handle(await Widget.getLaunchAction());
    } catch {
      // the native side is missing (an old build): nothing to do
    }
  };
  // The app may come back while the widget is still sending: then neither the queue nor the
  // server has the completion yet, and the widget says when it is through.
  onAppResume(() => void catchUp());
  void addPluginListener('opendoist', 'completions', () => void catchUp()).catch(() => {});
  void addPluginListener<LaunchAction>('opendoist', 'widgetAction', handle);
  // System Back closes what is open inside the app first; with nothing left, the app goes to the background.
  void onBackButtonPress(() => {
    if (!handleBack()) void Widget.exitApp().catch(() => {});
  });
  void check();
  void catchUp(true);
  document.addEventListener('visibilitychange', () => {
    if (timer) clearTimeout(timer);
    push();
    if (document.hidden) return;
    void check();
    void catchUp();
  });
}
