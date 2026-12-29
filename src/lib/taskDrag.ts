import type { Due, Task } from '../api/types';
import type { DatePick } from '../components/Pickers';
import { currentId, useStore, type NewTask } from '../store/store';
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
 * A selected task carries the whole selection with it.
 */
export function dragIds(id: string) {
  const { selected } = useStore.getState();
  return selected.has(id) && selected.size > 1 ? [...selected] : [id];
}

export function startTaskDrag(e: React.DragEvent, id: string, sub = false) {
  const ids = dragIds(id);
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
  return ids.map((id) => byId.get(currentId(id))).filter((x): x is Task => !!x);
};

/** Copies of tasks, each with a change: the copy keeps everything else, sub-tasks aside. */
async function copyTasks(tasks: Task[], patch: (task: Task, index: number) => Partial<NewTask>) {
  const s = useStore.getState();
  for (const [index, x] of tasks.entries())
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
      ...patch(x, index),
    });
}

/** Moves (or copies) tasks to a project (null: the Inbox), out of any section or parent, with an undo toast. */
export function moveTasksToProject(ids: string[], projectId: string | null, copy = false) {
  if (projectId) projectId = currentId(projectId);
  const s = useStore.getState();
  const where = projectId ? s.projects.find((p) => p.id === projectId)?.name ?? '' : t('inbox');
  const patch = { project_id: projectId, section_id: null, parent_id: null };
  if (copy) {
    const all = tasksById(ids);
    if (!all.length) return;
    void copyTasks(all, () => patch);
    return s.toast(tn('tasksCopiedTo', all.length, { name: all[0].title, project: where }));
  }
  const moving = tasksById(ids).filter((x) => (x.project_id ?? null) !== projectId || x.section_id || x.parent_id);
  if (!moving.length) return;
  const before = moving.map((x) => ({ id: x.id, patch: { project_id: x.project_id ?? null, section_id: x.section_id ?? null, parent_id: x.parent_id ?? null } }));
  s.updateTasks(moving.map((x) => ({ id: x.id, patch })));
  if (ids.length > 1) s.set({ selected: new Set() }); // the selection did its job, as after a bulk move
  s.toast(tn('tasksMovedTo', moving.length, { name: moving[0].title, project: where }), {
    label: t('undo'),
    run: () => useStore.getState().updateTasks(before),
  });
}

function copyTasksToDate(ids: string[], date: string) {
  const all = tasksById(ids);
  if (!all.length) return;
  void copyTasks(all, (x) => ({ due: { ...x.due, date } }));
  useStore.getState().toast(tn('tasksCopiedTo', all.length, { name: all[0].title, project: dueLabel({ date }) }));
}

/** Gives tasks a new date, keeping each one's time, with an undo toast that names the change. */
function moveTasksToDate(ids: string[], date: string, toast?: (n: number, first: Task) => string) {
  const s = useStore.getState();
  const moving = tasksById(ids).filter((x) => x.due?.date !== date);
  if (!moving.length) return;
  const before = moving.map((x) => ({ id: x.id, patch: { due: x.due ?? null } }));
  s.updateTasks(moving.map((x) => ({ id: x.id, patch: { due: { ...(x.due ?? {}), date } } })));
  if (ids.length > 1) s.set({ selected: new Set() });
  if (!toast) return;
  s.toast(toast(moving.length, moving[0]), {
    label: t('undo'),
    run: () => useStore.getState().updateTasks(before),
  });
}

/** The last "new date" message. A picker changes the time, the day and the repeat one by one: they share one message and one Undo. */
let lastRedate: { toast: number; key: string; before: { id: string; patch: Partial<Task> }[] } | null = null;

function sayRedated(ids: string[], text: string, before: { id: string; patch: Partial<Task> }[]) {
  const s = useStore.getState();
  const key = ids.map(currentId).sort().join();
  const earlier = lastRedate?.key === key && s.toasts.some((x) => x.id === lastRedate!.toast) ? lastRedate : null;
  if (earlier) {
    s.dismissToast(earlier.toast);
    before = [...earlier.before, ...before.filter((x) => !earlier.before.some((y) => currentId(y.id) === currentId(x.id)))];
  }
  const all = before;
  lastRedate = { toast: s.toast(text, { label: t('undo'), run: () => useStore.getState().updateTasks(all) }), key, before };
}

/** What a new date or repeat did to one task. */
function redatedText(x: Task, patch: Partial<Task>) {
  if (patch.due) return t('dateMoved', { name: x.title, date: dueLabel(patch.due) });
  return patch.recurrence ? t('nowRepeats', { name: x.title, repeat: patch.recurrence }) : t('noLongerRepeats', { name: x.title });
}

/** Gives one task the date and repeat picked for it, with an undo toast that names the change. */
export function redateTask(id: string, due: Due, recurrence: string | null) {
  const [x] = tasksById([id]);
  if (!x) return;
  const patch: Partial<Task> = {};
  if (due.date !== x.due?.date || due.time !== x.due?.time) patch.due = due;
  if (recurrence !== (x.recurrence ?? null)) patch.recurrence = recurrence;
  if (!Object.keys(patch).length) return;
  useStore.getState().updateTasks([{ id: x.id, patch }]);
  sayRedated([x.id], redatedText(x, patch), [{ id: x.id, patch: { due: x.due ?? null, recurrence: x.recurrence ?? null } }]);
}

/**
 * One date choice for several tasks. Each keeps whatever was not picked: its day, time and repeat.
 * A task given only a time or a repeat, and having no day, gets today. No date (`due` null without a
 * repeat pick) removes date and repeat, after a question when a repeat would stop. With an undo toast.
 */
export async function redateTasks(
  ids: string[],
  due: Due | null,
  recurrence: string | null,
  picked: DatePick,
  confirmStop: (title: string, n: number) => Promise<boolean>,
) {
  const clearing = !due && !picked.repeat;
  if (clearing) {
    const repeating = tasksById(ids).filter((x) => x.recurrence);
    if (repeating.length && !(await confirmStop(repeating[0].title, repeating.length))) return;
  }
  const s = useStore.getState();
  const changes: { id: string; patch: Partial<Task> }[] = [];
  const before: { id: string; patch: Partial<Task> }[] = [];
  let first: Task | undefined;
  for (const x of tasksById(ids)) {
    const patch: Partial<Task> = {};
    if (clearing) {
      if (x.due || x.recurrence) Object.assign(patch, { due: null, recurrence: null });
    } else {
      if (picked.repeat && recurrence !== (x.recurrence ?? null)) patch.recurrence = recurrence;
      if (due && (picked.day || picked.time || (recurrence && !x.due))) {
        const next: Due = { ...x.due, date: picked.day ? due.date : (x.due?.date ?? todayYmd()) };
        if (picked.time) {
          if (due.time) next.time = due.time;
          else delete next.time;
        }
        if (next.date !== x.due?.date || next.time !== x.due?.time) patch.due = next;
      }
    }
    if (!Object.keys(patch).length) continue;
    first ??= x;
    changes.push({ id: x.id, patch });
    before.push({ id: x.id, patch: { due: x.due ?? null, recurrence: x.recurrence ?? null } });
  }
  if (!changes.length) return;
  s.updateTasks(changes);
  sayRedated(ids, clearing ? tn('datesCleared', changes.length) : changes.length === 1 ? redatedText(first!, changes[0].patch) : t('datesChanged', { n: changes.length }), before);
}

/** Gives tasks today's date, keeping each one's time, with an undo toast. */
export function moveTasksToToday(ids: string[], copy = false) {
  if (copy) return copyTasksToDate(ids, todayYmd());
  moveTasksToDate(ids, todayYmd(), (n, first) => tn('tasksMovedTo', n, { name: first.title, project: t('today') }));
}

/** The choices of "Later", each a day counted from today. */
export function laterChoices(now = new Date()): { key: string; label: string; date: string }[] {
  const month = new Date(now.getFullYear(), now.getMonth() + 2, 0);
  month.setDate(Math.min(now.getDate(), month.getDate()));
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
export async function toSomeday(ids: string[], confirmStop: () => Promise<boolean>) {
  let tasks = tasksById(ids);
  if (tasks.some((x) => x.recurrence)) {
    if (!(await confirmStop())) return;
    tasks = tasksById(ids);
  }
  if (!tasks.length) return;
  const s = useStore.getState();
  const label = s.labels.find((l) => l.name.toLowerCase() === 'someday') ?? (await s.addLabel('someday', '#8a9099'));
  if (!label) return;
  const id = label.id;
  const before = tasks.map((x) => ({ id: x.id, patch: { due: x.due ?? null, recurrence: x.recurrence ?? null, labels: x.labels ?? [] } }));
  s.updateTasks(tasks.map((x) => ({
    id: x.id,
    patch: { due: null, recurrence: null, labels: [...new Set([...(x.labels ?? []), id])] },
  })));
  if (ids.length > 1) s.set({ selected: new Set() });
  s.toast(tn('somedayToast', tasks.length, { name: tasks[0].title }), {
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
export function taskDragOver(e: React.DragEvent) {
  if (!carriesTask(e)) return false;
  e.preventDefault();
  e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move';
  return true;
}

type CopyTarget = { date: string } | {
  project_id: string | null;
  section_id: string | null;
  rows?: Task[];
  before?: string | null;
};

export function moveBoardTasks(ids: string[], target: { date: string } | { section_id: string | null }) {
  if ('date' in target) return moveTasksToDate(ids, target.date);
  const moving = tasksById(ids).filter((task) => (task.section_id ?? null) !== target.section_id);
  if (!moving.length) return;
  const s = useStore.getState();
  s.updateTasks(moving.map(({ id }) => ({ id, patch: target })));
  if (ids.length > 1) s.set({ selected: new Set() });
}

/** Consume Alt drops before the list or board can move the original. */
export function copyOnDrop(e: React.DragEvent, target: CopyTarget) {
  if (!e.altKey || !carriesTask(e)) return false;
  e.preventDefault();
  const ids = droppedTasks(e);
  if ('date' in target) {
    copyTasksToDate(ids, target.date);
    return true;
  }
  const { project_id, section_id, rows = [], before } = target;
  const tasks = tasksById(ids);
  const i = before ? rows.findIndex((x) => x.id === before) : rows.length;
  if (i < 0 || !tasks.length) return true;
  const next = rows[i]?.position;
  const prev = rows[i - 1]?.position;
  const step = next != null && prev != null ? (next - prev) / (tasks.length + 1) : 1000;
  const start = prev ?? (next != null ? next - step * (tasks.length + 1) : Date.now());
  void copyTasks(tasks, (_, index) => ({ project_id, section_id, position: start + step * (index + 1) }));
  return true;
}

function dropProps(take: (ids: string[], copy: boolean) => void) {
  const on = (e: React.DragEvent, v: boolean) => e.currentTarget.classList.toggle('drop-on', v);
  return {
    onDragOver: (e: React.DragEvent) => {
      if (!taskDragOver(e)) return;
      on(e, true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) on(e, false);
    },
    onDrop: (e: React.DragEvent) => {
      if (!carriesTask(e)) return;
      e.preventDefault();
      on(e, false);
      take(droppedTasks(e), e.altKey);
    },
  };
}
