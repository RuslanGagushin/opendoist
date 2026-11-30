// Desktop reminders: the app hands the reminders of the coming week to Electron's
// main process, which shows them as system notifications even with the window
// hidden in the tray. (Android schedules its own alarms: see widget.ts.)
import { upcomingReminders } from './reminders';
import { useStore } from '../store/store';

export function initDesktopNotifications() {
  const native = window.otNative;
  if (!native?.setReminders) return;

  let last = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  const push = () => {
    timer = null;
    const s = useStore.getState();
    const items = s.token ? upcomingReminders(s.reminders, s.tasks) : [];
    const key = JSON.stringify(items);
    if (key === last) return;
    last = key;
    native.setReminders!(items);
  };
  useStore.subscribe((s, prev) => {
    if (s.tasks !== prev.tasks || s.reminders !== prev.reminders || s.token !== prev.token) {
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
      if (task && !task.completed_at) void s.toggleTask(task.id);
    } else {
      s.set({ detailTaskId: a.taskId, quickAdd: { open: false } });
    }
  });
}
