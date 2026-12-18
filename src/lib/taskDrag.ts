import type { Due, Task } from '../api/types';
import { useStore } from '../store/store';
import { addDays, dueLabel, todayYmd, ymd } from './dates';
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
  // Copy is allowed too: Alt (Option) on the drop copies instead of moving.
  e.dataTransfer.effectAllowed = 'copyMove';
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

const tasksById = (ids: string[]) => {
  const byId = new Map(useStore.getState().tasks.map((x) => [x.id, x]));
  return ids.map((id) => byId.get(id)).filter((x): x is Task => !!x);
};

/** Copies of tasks, each with a change: the copy keeps everything else, sub-tasks aside. */
async function copyTasks(tasks: Task[], patch: Partial<Task>) {
  const s = useStore.getState();
  for (const x of tasks)
    await s.addTask({
      title: x.title,
      description: x.description,
      project_id: x.project_id,
      section_id: x.section_id,
      parent_id: null,
      priority: x.priority,
      due: x.due,
      deadline: x.deadline,
      estimate_minutes: x.estimate_minutes ?? null,
      labels: x.labels,
      recurrence: x.recurrence,
      ...(patch as object),
    });
}

/** Moves (or copies) tasks to a project (null: the Inbox), out of any section or parent, with an undo toast. */
export function moveTasksToProject(ids: string[], projectId: string | null, copy = false) {
  const s = useStore.getState();
  const where = projectId ? s.projects.find((p) => p.id === projectId)?.name ?? '' : t('inbox');
  const patch = { project_id: projectId, section_id: null, parent_id: null };
  if (copy) {
    const all = tasksById(ids);
    if (!all.length) return;
    void copyTasks(all, patch);
    return s.toast(tn('tasksCopiedTo', all.length, { name: all[0].title, project: where }));
  }
  const moving = tasksById(ids).filter((x) => (x.project_id ?? null) !== projectId);
  if (!moving.length) return;
  const before = moving.map((x) => ({ id: x.id, patch: { project_id: x.project_id ?? null, section_id: x.section_id ?? null, parent_id: x.parent_id ?? null } }));
  s.updateTasks(moving.map((x) => ({ id: x.id, patch })));
  if (ids.length > 1) s.set({ selected: new Set() }); // the selection did its job, as after a bulk move
  s.toast(tn('tasksMovedTo', moving.length, { name: moving[0].title, project: where }), {
    label: t('undo'),
    run: () => useStore.getState().updateTasks(before),
  });
}

/** Gives tasks a new date, keeping each one's time, with an undo toast that names the change. */
export function moveTasksToDate(ids: string[], date: string, toast: (n: number, first: Task) => string, copy = false) {
  const s = useStore.getState();
  if (copy) {
    const all = tasksById(ids);
    if (!all.length) return;
    void copyTasks(all, { due: { ...(all[0].due ?? {}), date } as Due });
    return s.toast(tn('tasksCopiedTo', all.length, { name: all[0].title, project: dueLabel({ date }) }));
  }
  const moving = tasksById(ids).filter((x) => x.due?.date !== date);
  if (!moving.length) return;
  const before = moving.map((x) => ({ id: x.id, patch: { due: x.due ?? null } }));
  s.updateTasks(moving.map((x) => ({ id: x.id, patch: { due: { ...(x.due ?? {}), date } } })));
  if (ids.length > 1) s.set({ selected: new Set() });
  s.toast(toast(moving.length, moving[0]), {
    label: t('undo'),
    run: () => useStore.getState().updateTasks(before),
  });
}

/** Gives tasks today's date, keeping each one's time, with an undo toast. */
export function moveTasksToToday(ids: string[], copy = false) {
  moveTasksToDate(ids, todayYmd(), (n, first) => tn('tasksMovedTo', n, { name: first.title, project: t('today') }), copy);
}

/** The choices of "Later", each a day counted from today. */
export function laterChoices(): { key: string; label: string; date: string }[] {
  const now = new Date();
  const month = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(now.getDate(), 28));
  return [
    { key: 'tomorrow', label: t('laterTomorrow'), date: ymd(addDays(now, 1)) },
    { key: 'week', label: t('laterNextWeek'), date: ymd(addDays(now, 7)) },
    { key: 'three', label: t('laterThreeWeeks'), date: ymd(addDays(now, 21)) },
    { key: 'month', label: t('laterNextMonth'), date: ymd(month) },
  ];
}

/** Puts tasks off to a day, keeping their time. */
export function putOff(ids: string[], date: string) {
  moveTasksToDate(ids, date, (n, first) => (n === 1 ? `“${first.title}”: ` : `${n} · `) + t('laterToast', { date: dueLabel({ date }) }));
}

/** The someday shelf: no date, and the @someday label, so the label's view lists the shelf. */
export async function toSomeday(ids: string[]) {
  const s = useStore.getState();
  const tasks = tasksById(ids);
  if (!tasks.length) return;
  const label = s.labels.find((l) => l.name.toLowerCase() === 'someday') ?? (await s.addLabel('someday', '#8a9099'));
  if (!label) return;
  const id = label.id;
  const before = tasks.map((x) => ({ id: x.id, patch: { due: x.due ?? null, recurrence: x.recurrence ?? null, labels: x.labels } }));
  s.updateTasks(tasks.map((x) => ({ id: x.id, patch: { due: null, recurrence: null, labels: x.labels.includes(id) ? x.labels : [...x.labels, id] } })));
  if (ids.length > 1) s.set({ selected: new Set() });
  s.toast(tasks.length === 1 ? t('somedayToast', { name: tasks[0].title }) : `${tasks.length} · ${t('someday')}`, {
    label: t('undo'),
    run: () => useStore.getState().updateTasks(before),
  });
}

/** Drop-target props for a sidebar row that takes tasks into a project (null: the Inbox). */
export function projectDropProps(projectId: string | null) {
  return dropProps((ids, copy) => moveTasksToProject(ids, projectId, copy));
}

/** Drop-target props for the sidebar's Today: a task dropped there is due today. */
export const todayDropProps = () => dropProps(moveTasksToToday);

/** Alt (Option on a Mac) held at the drop copies instead of moving. */
const wantsCopy = (e: React.DragEvent) => e.altKey;

function dropProps(take: (ids: string[], copy: boolean) => void) {
  const on = (e: React.DragEvent, v: boolean) => e.currentTarget.classList.toggle('drop-on', v);
  return {
    onDragOver: (e: React.DragEvent) => {
      if (!carriesTask(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = wantsCopy(e) ? 'copy' : 'move';
      on(e, true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) on(e, false);
    },
    onDrop: (e: React.DragEvent) => {
      if (!carriesTask(e)) return;
      e.preventDefault();
      on(e, false);
      take(droppedTasks(e), wantsCopy(e));
    },
  };
}
