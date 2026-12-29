import { currentId, useStore } from '../store/store';
import type { Task } from '../api/types';
import { isTouch } from './a11y';
import { dueLabel } from './dates';
import { t } from './i18n';

/**
 * After a task is added: its row, when it is on screen, says so itself and takes the keyboard if
 * nothing else has it. A task that landed out of sight is named, with where it went and a way to it.
 */
export function sayAdded(task: Task | null) {
  if (!task || task.parent_id) return;
  setTimeout(() => {
    const id = currentId(task.id);
    const s = useStore.getState();
    const now = s.tasks.find((x) => x.id === id);
    if (!now) return;
    const row = [...document.querySelectorAll<HTMLElement>('.content [data-task-id]')].find((el) => {
      if (el.dataset.taskId !== id) return false;
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
    });
    if (row) {
      if (!isTouch() && document.activeElement === document.body) row.querySelector<HTMLElement>('.title')?.focus({ preventScroll: true });
      return;
    }
    const project = s.projects.find((p) => p.id === now.project_id)?.name ?? t('inbox');
    const place = project + (now.due ? ' · ' + dueLabel(now.due) : '');
    s.toast(t('taskAdded', { name: now.title, place }), {
      label: t('openTask'),
      run: () => useStore.getState().set({ detailTaskId: currentId(task.id) }),
    });
  }, 60);
}
