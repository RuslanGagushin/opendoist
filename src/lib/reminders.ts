import type { Reminder, Task } from '../api/types';
import { locale } from './i18n';
import { parseYmd } from './dates';

/** Quick choices for a reminder relative to the task's due time (minutes; negative = before). */
export const RELATIVE_CHOICES = [0, -10, -30, -60, -120, -1440];

export function offsetLabel(min: number): string {
  if (min === 0) return 'At time of task';
  const before = min < 0;
  const m = Math.abs(min);
  let s: string;
  if (m % 1440 === 0) s = m === 1440 ? '1 day' : `${m / 1440} days`;
  else if (m % 60 === 0) s = m === 60 ? '1 hour' : `${m / 60} hours`;
  else s = `${m} min`;
  return `${s} ${before ? 'before' : 'after'}`;
}

export function reminderLabel(r: Reminder): string {
  if (r.kind === 'relative') return offsetLabel(r.offset_minutes ?? 0);
  if (r.kind === 'deadline') {
    const m = r.offset_minutes ?? 0;
    return m === 0 ? 'On the deadline (9:00)' : `${offsetLabel(m)} the deadline`;
  }
  if (r.kind === 'arrive' || r.kind === 'leave') return r.kind === 'arrive' ? 'On arriving at a place' : 'On leaving a place';
  return r.fire_at ? fmtWhen(r.fire_at) : '—';
}

export function fmtWhen(ms: number): string {
  return new Date(ms).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function at(date: string, time: string | undefined): number {
  const d = parseYmd(date);
  const [h, m] = (time ?? '09:00').split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

/**
 * When a reminder fires. The server stores fire_at for every kind it can compute,
 * but a reminder made offline (or whose task date just changed here) may not have
 * it yet, so relative and deadline kinds are worked out from the task as the server
 * does: from the due time, or 09:00 on a date without a time.
 */
export function fireAt(r: Reminder, task: Task | undefined): number | null {
  if (task) {
    if (r.kind === 'relative' && task.due) return at(task.due.date, task.due.time) + (r.offset_minutes ?? 0) * 60_000;
    if (r.kind === 'deadline' && task.deadline) return at(task.deadline, undefined) + (r.offset_minutes ?? 0) * 60_000;
  }
  return r.kind === 'absolute' ? r.fire_at : (r.fire_at ?? null);
}

export interface Upcoming {
  id: string;
  taskId: string;
  title: string;
  fireAt: number;
}

/** Reminders of open tasks that fire in the coming days, soonest first. */
export function upcomingReminders(reminders: Reminder[], tasks: Task[], days = 7): Upcoming[] {
  const now = Date.now();
  const until = now + days * 86_400_000;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out: Upcoming[] = [];
  for (const r of reminders) {
    if (r.deleted_at || r.dismissed_at || r.kind === 'arrive' || r.kind === 'leave') continue;
    if (r.id.startsWith('tmp:') || r.task_id.startsWith('tmp:')) continue; // not on the server yet
    const task = byId.get(r.task_id);
    if (!task || task.completed_at || task.deleted_at) continue;
    const when = fireAt(r, task);
    if (when === null || when <= now || when > until) continue;
    out.push({ id: r.id, taskId: task.id, title: task.title, fireAt: when });
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}
