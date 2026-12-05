import type { Task } from '../api/types';
import { locale } from './i18n';

export type SortBy = 'manual' | 'date' | 'priority' | 'name' | 'added';
export interface SortPref {
  by: SortBy;
  dir: 'asc' | 'desc';
}
export const DEFAULT_SORT: SortPref = { by: 'manual', dir: 'asc' };

const byPos = (a: Task, b: Task) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const dueKey = (x: Task) => (x.due ? x.due.date + ' ' + (x.due.time ?? '99:99') : null);

/**
 * Sort a list of tasks. "manual" keeps the given fallback order (the list's own
 * manual order, or a view's default such as time-then-priority in Today).
 * Ties always fall back to manual order, so the result is stable.
 */
export function sortTasks(list: Task[], pref: SortPref, fallback: (a: Task, b: Task) => number = byPos): Task[] {
  const sign = pref.dir === 'desc' ? -1 : 1;
  let cmp: (a: Task, b: Task) => number;
  switch (pref.by) {
    case 'date':
      cmp = (a, b) => {
        const ka = dueKey(a);
        const kb = dueKey(b);
        if (ka === kb) return 0;
        if (ka === null) return 1; // tasks without a date stay last in both directions
        if (kb === null) return -1;
        return sign * ka.localeCompare(kb);
      };
      break;
    case 'priority':
      cmp = (a, b) => sign * (a.priority - b.priority); // ascending = P1 first
      break;
    case 'name':
      cmp = (a, b) => sign * a.title.localeCompare(b.title, locale(), { sensitivity: 'base', numeric: true });
      break;
    case 'added':
      cmp = (a, b) => sign * (a.created_at - b.created_at); // ascending = oldest first
      break;
    default:
      return [...list].sort(fallback);
  }
  return [...list].sort((a, b) => cmp(a, b) || fallback(a, b));
}
