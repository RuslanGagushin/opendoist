import type { Reminder, Task } from '../api/types';
import { locale, t, tn } from './i18n';
import { parseYmd } from './dates';

/** Quick choices for a reminder relative to the task's due time (minutes; negative = before). */
export const RELATIVE_CHOICES = [0, -10, -30, -60, -120, -1440];

export function offsetLabel(min: number): string {
  if (min === 0) return t('reminderAtTime');
  const m = Math.abs(min);
  let s: string;
  if (m % 1440 === 0) s = tn('daysN', m / 1440);
  else if (m % 60 === 0) s = tn('hoursN', m / 60);
  else s = t('minutesN', { n: m });
  return t(min < 0 ? 'reminderBefore' : 'reminderAfter', { t: s });
}

export function reminderLabel(r: Reminder): string {
  if (r.kind === 'relative') return offsetLabel(r.offset_minutes ?? 0);
  if (r.kind === 'deadline') {
    const m = r.offset_minutes ?? 0;
    return m === 0 ? t('reminderOnDeadline') : t('reminderDeadlineOffset', { t: offsetLabel(m) });
  }
  if (r.kind === 'arrive' || r.kind === 'leave') return t(r.kind === 'arrive' ? 'reminderArrive' : 'reminderLeave');
  return r.fire_at ? fmtWhen(r.fire_at) : '—';
}

export function fmtWhen(ms: number): string {
  return new Date(ms).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function at(date: string, time?: string, tz?: string): number {
  if (tz) {
    const wall = Date.parse(`${date}T${time || '09:00'}:00Z`);
    try {
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
      });
      // Recheck the offset at the resulting instant in case the date crosses a DST change.
      let instant = wall;
      for (let i = 0; i < 2; i++) {
        const p = Object.fromEntries(fmt.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
        const delta = wall - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
        if (!delta) break;
        instant += delta;
      }
      return instant;
    } catch {
      // Unknown zone on this device: use the local clock.
    }
  }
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
  const offset = (r.offset_minutes ?? 0) * 60_000;
  if (r.kind === 'relative') {
    const due = task?.due;
    return due ? at(due.date, due.time, due.tz) + offset : null;
  }
  if (r.kind === 'deadline') return task?.deadline ? at(task.deadline) + offset : null;
  return r.fire_at ?? null;
}

export interface Upcoming {
  id: string;
  taskId: string;
  title: string;
  fireAt: number;
  occurrence?: string;
}

/** Reminders of open tasks that fire in the coming days, soonest first; with `late`, also those due up to that many ms ago. */
export function upcomingReminders(reminders: Reminder[], tasks: Task[], days = 7, autoMinutes = 0, late = 0): Upcoming[] {
  const now = Date.now();
  const since = now - late;
  const until = now + days * 86_400_000;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out: Upcoming[] = [];
  for (const r of reminders) {
    if (r.deleted_at || r.dismissed_at || r.kind === 'arrive' || r.kind === 'leave') continue;
    const task = byId.get(r.task_id);
    if (!task || task.completed_at || task.deleted_at) continue;
    const when = fireAt(r, task);
    if (when === null || when <= since || when > until) continue;
    out.push({ id: r.id, taskId: task.id, title: task.title, fireAt: when, occurrence: task.recurrence ? task.due?.date : undefined });
  }
  if (autoMinutes >= 0) {
    const manual = new Set(out.map((r) => r.taskId + '@' + Math.floor(r.fireAt / 60_000)));
    for (const task of tasks) {
      if (!task.due?.time || task.completed_at || task.deleted_at || task.skipped) continue;
      const when = at(task.due.date, task.due.time, task.due.tz) - autoMinutes * 60_000;
      if (!(when > since && when <= until) || manual.has(task.id + '@' + Math.floor(when / 60_000))) continue;
      out.push({ id: 'auto:' + task.id, taskId: task.id, title: task.title, fireAt: when, occurrence: task.recurrence ? task.due?.date : undefined });
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}
