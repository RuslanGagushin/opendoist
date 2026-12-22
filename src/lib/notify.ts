// Desktop reminders: the app hands the reminders of the coming week to Electron's
// main process, which shows them as system notifications even with the window
// hidden in the tray. (Android schedules its own alarms: see widget.ts.)
import { upcomingReminders } from './reminders';
import { useLayout } from '../store/layout';
import { useStore } from '../store/store';

/** How late the main process still shows a reminder (LATE_LIMIT in electron/main.cjs). */
const LATE_LIMIT = 6 * 3600_000;

export function initDesktopNotifications() {
  const native = window.otNative;
  if (!native?.setReminders) return;

  let last = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  const push = () => {
    timer = null;
    const s = useStore.getState();
    const minutes = useLayout.getState().autoReminder;
    // Those just due stay on the list: the main process may not have shown them yet.
    const items = s.token ? upcomingReminders(s.reminders, s.tasks, 7, minutes, LATE_LIMIT) : [];
    // Snoozed reminders are no longer upcoming, but stay valid while their task is open.
    const open = new Set(s.tasks.filter((task) => !task.completed_at && !task.deleted_at).map((task) => task.id));
    const active = s.token ? s.reminders.filter((r) => open.has(r.task_id) && !r.deleted_at && !r.dismissed_at).map((r) => r.id) : [];
    if (s.token && minutes >= 0) {
      for (const task of s.tasks) if (open.has(task.id) && task.due?.time && !task.skipped) active.push('auto:' + task.id);
    }
    const key = JSON.stringify([items, active]);
    if (key === last) return;
    last = key;
    native.setReminders!(items, active);
  };
  useLayout.subscribe((s, prev) => {
    if (s.autoReminder !== prev.autoReminder) push();
  });
  useStore.subscribe((s, prev) => {
    if (s.token !== prev.token) {
      native.setReminders!([], []);
      last = '';
      push();
    } else if (s.tasks !== prev.tasks || s.reminders !== prev.reminders) {
      if (!timer) timer = setTimeout(push, 500);
    }
  });
  push();
  // The window of "the coming week" moves on by itself.
  setInterval(push, 3600_000);

  native.onNotifyAction?.((a) => {
    const s = useStore.getState();
    if (a.action === 'done') {
      const task = s.tasks.find((x) => x.id === a.taskId);
      if (task && !task.completed_at && a.occurrence === (task.recurrence ? task.due?.date : undefined)) {
        void s.toggleTask(task.id);
      }
    } else {
      s.set({ detailTaskId: a.taskId, quickAdd: { open: false } });
    }
  });
}
