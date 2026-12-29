import { locale, t } from './i18n';
import type { Due } from '../api/types';

const pad = (n: number) => String(n).padStart(2, '0');

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function todayYmd(): string {
  return ymd(new Date());
}

export function dayDiff(a: string, b: string): number {
  return Math.round((parseYmd(a).getTime() - parseYmd(b).getTime()) / 86_400_000);
}

export function startOfWeek(d: Date): Date {
  // Monday-first weeks, as in the ru locale.
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const wd = (r.getDay() + 6) % 7;
  return addDays(r, -wd);
}

export function nextWeekday(target: number): Date {
  // target: 0 Sunday … 6 Saturday; strictly after today
  const now = new Date();
  let diff = (target - now.getDay() + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(now, diff);
}

const dayFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * A calendar day in words, as `toLocaleDateString` gives it, but with the formatter kept: building
 * one for every row was a fifth of a long list's opening. The day is formatted in UTC, so a kept
 * formatter stays right when the computer moves to another time zone.
 */
export function formatDay(d: Date, options: Intl.DateTimeFormatOptions): string {
  const key = locale() + JSON.stringify(options);
  let f = dayFormats.get(key);
  if (!f) dayFormats.set(key, (f = new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'UTC' })));
  return f.format(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

export function weekdayName(d: Date, style: 'long' | 'short' = 'long'): string {
  return formatDay(d, { weekday: style });
}

export function monthDay(d: Date): string {
  return formatDay(d, { day: 'numeric', month: 'short' });
}

/** Relative label for a due date. */
export function dueLabel(due: Due | null | undefined): string {
  if (!due) return '';
  const diff = dayDiff(due.date, todayYmd());
  const d = parseYmd(due.date);
  let s: string;
  if (diff === 0) s = t('today');
  else if (diff === 1) s = t('tomorrow');
  else if (diff === -1) s = t('yesterday');
  else if (diff > 1 && diff < 7) s = cap(weekdayName(d));
  else if (d.getFullYear() === new Date().getFullYear()) s = monthDay(d);
  else s = formatDay(d, { day: 'numeric', month: 'short', year: 'numeric' });
  if (due.time) s += ' ' + due.time;
  return s;
}

/**
 * Colour class of a date chip: overdue red, today green, tomorrow orange, this week purple.
 * A time earlier today is 'past': still today's task, shown muted rather than red, because
 * red means "carried over from an earlier day" everywhere else (the Overdue group and its count).
 */
export function dueTone(due: Due | null | undefined): 'overdue' | 'past' | 'today' | 'tomorrow' | 'week' | 'later' | '' {
  if (!due) return '';
  const diff = dayDiff(due.date, todayYmd());
  if (diff < 0) return 'overdue';
  if (diff === 0) {
    if (due.time) {
      const now = new Date();
      if (due.time < `${pad(now.getHours())}:${pad(now.getMinutes())}`) return 'past';
    }
    return 'today';
  }
  if (diff === 1) return 'tomorrow';
  if (diff < 7) return 'week';
  return 'later';
}

export function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** "Last synced 10:42", "… yesterday at 18:05" or "… Nov 29": how fresh the saved data is. */
export function lastSyncedLabel(ts: number): string {
  const d = new Date(ts);
  const time = d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  const diff = dayDiff(todayYmd(), ymd(d));
  if (diff === 0) return t('lastSynced', { when: time });
  if (diff === 1) return t('lastSyncedYesterday', { time });
  return t('lastSynced', { when: formatDay(d, { day: 'numeric', month: 'short' }) });
}

/** The server's host and port, for showing which server an account lives on. */
export function serverHost(server: string | null): string {
  if (!server) return '';
  try {
    return new URL(server).host;
  } catch {
    return server;
  }
}

/** "Today · Thu, Dec 24", "Dec 26 · Saturday": what the day is called first, the rest after a dot. */
export function dayHeading(date: string): string {
  const d = parseYmd(date);
  const diff = dayDiff(date, todayYmd());
  const base = formatDay(d, { day: 'numeric', month: 'short' });
  const wd = cap(weekdayName(d));
  if (diff === 0 || diff === 1) return `${t(diff ? 'tomorrow' : 'today')} · ${formatDay(d, { weekday: 'short', day: 'numeric', month: 'short' })}`;
  return `${base} · ${wd}`;
}

/** A length of time, short: "45m", "2h", "1h 30m". */
export function minutesLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** Minutes from a typed length: "1h 20m", "1.5h", "1:20", "45 min", "45"; null when it is not one, or over a day. */
export function parseMinutes(text: string): number | null {
  const s = text.trim().toLowerCase().replace(',', '.');
  const m =
    /^(\d{1,2}):([0-5]\d)$/.exec(s) ??
    /^(?:(\d{1,2}(?:\.\d+)?) ?h(?:(?:ou)?rs?|ours?)?)? ?(?:(\d{1,4}) ?m?(?:in(?:ute)?s?)?)?$/.exec(s);
  if (!s || !m) return null;
  const n = Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0));
  return n > 0 && n <= 24 * 60 ? n : null;
}

/** The estimated time of a list's tasks, or '' when none carries one. */
export function plannedLabel(tasks: { estimate_minutes?: number | null }[]): string {
  const sum = tasks.reduce((n, x) => n + (x.estimate_minutes ?? 0), 0);
  return sum ? minutesLabel(sum) : '';
}
