// What the screens read out of the store's lists.
import type { Project, Task } from '../api/types';
import { byPos } from './ops';

/** The default order of a day's tasks on every screen: by time (untimed last), then priority, then by hand. */
export const byTime = (a: Task, b: Task) =>
  (a.due?.time || '99').localeCompare(b.due?.time || '99') || a.priority - b.priority || byPos(a, b);

export function openTasks(tasks: Task[]): Task[] {
  return tasks.filter((x) => !x.completed_at && !x.deleted_at && !x.skipped);
}

/** Open tasks that lists show: those of archived projects stay out of Today, Upcoming and labels. */
export function liveTasks(tasks: Task[], projects: Project[]): Task[] {
  const archived = new Set(projects.filter((p) => p.archived).map((p) => p.id));
  const open = openTasks(tasks);
  return archived.size ? open.filter((x) => !x.project_id || !archived.has(x.project_id)) : open;
}

/** Away applies to each scheduled task independently of its parent's dates. */
export function awayTasks(tasks: Task[], projects: Project[], from: string, until: string) {
  return liveTasks(tasks, projects).filter((x) => x.due && x.due.date >= from && x.due.date <= until);
}

/** The tasks the Today view lists (overdue and today, top level): its count everywhere. */
export function todayCount(tasks: Task[], projects: Project[], today: string): number {
  return roots(liveTasks(tasks, projects).filter((x) => x.due && x.due.date <= today), tasks).length;
}

/** Top-level tasks of a list: those whose parent is not itself in the visible set. */
export function roots(list: Task[], all: Task[]): Task[] {
  const open = new Set(openTasks(all).map((x) => x.id));
  return list.filter((x) => !x.parent_id || !open.has(x.parent_id));
}

// Sub-tasks by parent, built once per tasks array (the store replaces the array on every change)
// instead of filtering every task for every row: that was O(rows × tasks) per render.
const childCache = new WeakMap<Task[], Map<string, Task[]>>();
const NO_TASKS: Task[] = [];

function childIndex(all: Task[]): Map<string, Task[]> {
  let m = childCache.get(all);
  if (!m) {
    m = new Map();
    for (const x of all) {
      if (!x.parent_id || x.deleted_at) continue;
      const list = m.get(x.parent_id);
      if (list) list.push(x);
      else m.set(x.parent_id, [x]);
    }
    for (const list of m.values()) list.sort(byPos);
    childCache.set(all, m);
  }
  return m;
}

/** Sub-tasks of a task in manual order. The array is shared: do not mutate it. */
export function childrenOf(id: string, all: Task[]): Task[] {
  return childIndex(all).get(id) ?? NO_TASKS;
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
