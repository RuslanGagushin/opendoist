import type { Task } from '../api/types';
import { useStore } from '../store/store';
import { todayYmd } from './dates';
import { t, tn } from './i18n';

/** The MIME type every task drag carries: list rows, board cards and the sidebar's targets share it. */
export const TASK_TYPE = 'text/x-task';

/** What is being dragged. A drop target cannot read the drag's data until the drop, so it reads this. */
let dragged: { ids: string[]; sub: boolean } | null = null;

const clear = () => {
  dragged = null;
  document.body.classList.remove('task-drag');
};

/**
 * Starts dragging a task. A selected task carries the whole selection with it.
 * `sub` marks a sub-task, which may go to a project but not into a list's order.
 */
export function startTaskDrag(e: React.DragEvent, id: string, sub = false) {
  const { selected } = useStore.getState();
  const ids = selected.has(id) && selected.size > 1 ? [...selected] : [id];
  e.dataTransfer.setData(TASK_TYPE, id);
  e.dataTransfer.effectAllowed = 'move';
  dragged = { ids, sub };
  document.body.classList.add('task-drag');
  document.addEventListener('dragend', clear, { once: true });
}

/** Whether a drag of a sub-task is under way. */
export const draggingSubTask = () => !!dragged?.sub;

/** Whether this drag event carries a task. */
export const carriesTask = (e: React.DragEvent) => e.dataTransfer.types.includes(TASK_TYPE);

/** The tasks a drop delivers: the dragged selection, or the one id the event carries. */
export function droppedTasks(e: React.DragEvent): string[] {
  if (dragged) return dragged.ids;
  const id = e.dataTransfer.getData(TASK_TYPE);
  return id ? [id] : [];
}

/** Moves tasks to a project (null: the Inbox), out of any section or parent, with an undo toast. */
export function moveTasksToProject(ids: string[], projectId: string | null) {
  const s = useStore.getState();
  const byId = new Map(s.tasks.map((x) => [x.id, x]));
  const moving = ids.map((id) => byId.get(id)).filter((x): x is Task => !!x && (x.project_id ?? null) !== projectId);
  if (!moving.length) return;
  const before = moving.map((x) => ({ id: x.id, patch: { project_id: x.project_id ?? null, section_id: x.section_id ?? null, parent_id: x.parent_id ?? null } }));
  s.updateTasks(moving.map((x) => ({ id: x.id, patch: { project_id: projectId, section_id: null, parent_id: null } })));
  if (ids.length > 1) s.set({ selected: new Set() }); // the selection did its job, as after a bulk move
  const where = projectId ? s.projects.find((p) => p.id === projectId)?.name ?? '' : t('inbox');
  s.toast(tn('tasksMovedTo', moving.length, { name: moving[0].title, project: where }), {
    label: t('undo'),
    run: () => useStore.getState().updateTasks(before),
  });
}

/** Gives tasks today's date, keeping each one's time, with an undo toast. */
export function moveTasksToToday(ids: string[]) {
  const s = useStore.getState();
  const today = todayYmd();
  const byId = new Map(s.tasks.map((x) => [x.id, x]));
  const moving = ids.map((id) => byId.get(id)).filter((x): x is Task => !!x && x.due?.date !== today);
  if (!moving.length) return;
  const before = moving.map((x) => ({ id: x.id, patch: { due: x.due ?? null } }));
  s.updateTasks(moving.map((x) => ({ id: x.id, patch: { due: { ...(x.due ?? {}), date: today } } })));
  if (ids.length > 1) s.set({ selected: new Set() });
  s.toast(tn('tasksMovedTo', moving.length, { name: moving[0].title, project: t('today') }), {
    label: t('undo'),
    run: () => useStore.getState().updateTasks(before),
  });
}

/** Drop-target props for a sidebar row that takes tasks into a project (null: the Inbox). */
export function projectDropProps(projectId: string | null) {
  return dropProps((ids) => moveTasksToProject(ids, projectId));
}

/** Drop-target props for the sidebar's Today: a task dropped there is due today. */
export const todayDropProps = () => dropProps(moveTasksToToday);

function dropProps(take: (ids: string[]) => void) {
  const on = (e: React.DragEvent, v: boolean) => e.currentTarget.classList.toggle('drop-on', v);
  return {
    onDragOver: (e: React.DragEvent) => {
      if (!carriesTask(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      on(e, true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) on(e, false);
    },
    onDrop: (e: React.DragEvent) => {
      if (!carriesTask(e)) return;
      e.preventDefault();
      on(e, false);
      take(droppedTasks(e));
    },
  };
}
