// Quick-add parsing on the device, so a typed line still means the same thing
// without a connection. The server's parser stays the authority when it can be
// reached; this one understands the common English forms:
//   dates     today, tomorrow, tmr, next week, this weekend, in 3 days,
//             monday, next fri, on tue, Dec 5, 5 December 2027, 2026-12-05
//   times     5pm, 5:30pm, at 9:15, 17:00
//   repeats   every day / weekday / week / month / year / monday / 3 days,
//             daily, weekly, monthly, yearly
//   priority  p1 … p4
//   project   #Name or #Name with spaces, #Project/Section
//   labels    @name (unknown names become new labels on save)
import type { Due, Label, Project, QuickAddChip, QuickAddResult, Section } from '../api/types';
import { addDays, ymd } from './dates';

const B = '(?<![\\p{L}\\p{N}_])'; // start of a word
const E = '(?![\\p{L}\\p{N}_])'; // end of a word

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
};
const FULL_DAYS = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const ANY_DAY = FULL_DAYS + '|mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';

type Hit = { start: number; end: number; kind: string };

/** The next date with weekday wd: today counts when allowToday is set. */
function weekday(now: Date, wd: number, allowToday: boolean): Date {
  let diff = (wd - now.getDay() + 7) % 7;
  if (diff === 0 && !allowToday) diff = 7;
  return addDays(now, diff);
}

function monthDate(now: Date, m: number, d: number, y?: number): Date | null {
  const year = y ?? now.getFullYear();
  const r = new Date(year, m, d);
  if (r.getMonth() !== m || r.getDate() !== d) return null; // Feb 30 and the like
  // Without a year, a date already gone this year means next year's.
  // 29 February has no next year's day: it stays words rather than become 1 March.
  if (y === undefined && ymd(r) < ymd(now)) return monthDate(now, m, d, year + 1);
  return r;
}

const pad = (n: number) => String(n).padStart(2, '0');

function clock(h: number, min: number, ampm?: string): string | null {
  if (ampm) {
    if (h < 1 || h > 12) return null;
    if (ampm.toLowerCase() === 'pm' && h !== 12) h += 12;
    if (ampm.toLowerCase() === 'am' && h === 12) h = 0;
  }
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

// Words the user wants kept as words: hidden from both parsers behind characters no language uses,
// one for one, so every position in the line stays right.
const MASK = '\uE000';

const wordRe = (word: string) => new RegExp(B + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + E, 'gu');

export const hasWord = (line: string, word: string) => wordRe(word).test(line);

export function maskWords(line: string, words: string[]): string {
  return words.reduce((s, w) => s.replace(wordRe(w), (m) => MASK.repeat(m.length)), line);
}

/** The parsed name with the hidden words back in it, or null when the parser did not keep every one. */
export function unmaskTitle(title: string, line: string, masked: string): string | null {
  if (line === masked) return title;
  const words = [...masked.matchAll(/\uE000+/g)].map((m) => line.slice(m.index!, m.index! + m[0].length));
  let i = 0;
  let same = true;
  const out = title.replace(/\uE000+/g, (m) => {
    const w = words[i++] ?? '';
    if (w.length !== m.length) same = false;
    return w;
  });
  return same && i === words.length ? out : null;
}

const DUE_KINDS = ['date', 'time', 'due', 'recurrence', 'evening', 'daypart'];

/** The words of a line that say when: what clearing its date turns back into words. */
export const dueWords = (line: string, chips: QuickAddChip[]) =>
  chips.filter((c) => DUE_KINDS.includes(c.kind)).map((c) => line.slice(c.start, c.end));

/** The "#" or "@" name being typed just before the caret. */
export function openName(line: string, caret: number): { sign: '#' | '@'; start: number; text: string } | null {
  const m = /(?:^|\s)([#@])([^#@]*)$/.exec(line.slice(0, caret));
  if (!m || (m[1] === '@' && /\s/.test(m[2]))) return null;
  return { sign: m[1] as '#' | '@', start: caret - m[2].length - 1, text: m[2] };
}

/**
 * The words to mark in the line. The server marks a typed date but not the time read with it
 * ("tomorrow" of "tomorrow 5pm"): where both parsers read the same time, its words are marked too.
 */
export function markedChips(result: QuickAddResult, local: QuickAddResult | null): QuickAddChip[] {
  const chips = result.chips.filter((c) => c.kind !== 'unmatched');
  const time = result.fields.due?.time;
  if (!time || local?.fields.due?.time !== time) return chips;
  return [...chips, ...local.chips.filter((c) => c.kind === 'time' && chips.every((x) => c.end <= x.start || c.start >= x.end))];
}

// How the server's languages (en, de, fr, it, es, pt, nl, tr, pl) say a time, without accents:
// the account's language decides which of them it reads, not this app's.
const AT = "(?:at|by|um|bis|a|a las?|alle|all'?|entro|as|ate|om|uiterlijk|saat|o|do|w)";
const NOON = new RegExp(`^(?:${AT} )?(?:noon|midday|mittags?|midi|mezzogiorno|mediodia|meio-dia|oglen?|poludnie)$`);
const MIDNIGHT = new RegExp(`^(?:${AT} )?(?:midnight|mitternacht|minuit|mezzanotte|medianoche|meia-noite|middernacht|gece yarisi|polnocy?)$`);
const HOUR = new RegExp(`^(${AT} )?(\\d{1,2})(?:[:.h](\\d{2}))? ?(am|pm|h|o'clock|uhr|heures?|horas|hs|uur)?$`);

/** Whether the words name this time and nothing else: "23:00", "at 5pm,", "by 9.30", "at 5", "noon", "um 17 Uhr". */
function saysTime(words: string, time: string): boolean {
  const w = words.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l').replace(/ı/g, 'i').replace(/’/g, "'")
    .replace(/\s+/g, ' ').replace(/([ap])\.m\b\.?/, '$1m').replace(/[\s,;.:!?)]+$/, '').trim();
  if (NOON.test(w)) return time === '12:00';
  if (MIDNIGHT.test(w)) return time === '00:00';
  const m = HOUR.exec(w);
  // A number alone may be a day of the month: something must say it is an hour.
  if (!m || !(m[1] || m[3] || m[4])) return false;
  return clock(+m[2], m[3] ? +m[3] : 0, m[4] === 'am' || m[4] === 'pm' ? m[4] : undefined) === time;
}

/**
 * Whether the line gives a time but no day. Both parsers still answer with a date then (today; the
 * server says tomorrow once the time has passed), which must not replace a day chosen before typing.
 * The server marks a time without a date as "due", the kind it also uses for dates, so its words decide.
 */
export function timeWithoutDay(line: string, { fields, chips }: QuickAddResult): boolean {
  const time = fields.due?.time;
  // "tonight" and "this morning" name today; a repeat has a first day of its own.
  if (!time || fields.recurrence || chips.some((c) => ['date', 'evening', 'daypart'].includes(c.kind))) return false;
  const dues = chips.filter((c) => c.kind === 'time' || c.kind === 'due');
  return dues.length > 0 && dues.every((c) => c.kind === 'time' || saysTime(line.slice(c.start, c.end), time));
}

export function parseQuickAdd(
  line: string,
  ctx: { projects: Project[]; sections: Section[]; labels: Label[] },
  now: Date = new Date(),
): QuickAddResult {
  const hits: Hit[] = [];
  const free = (s: number, e: number) => hits.every((h) => e <= h.start || s >= h.end);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  /** The first match of re that doesn't overlap an earlier hit; claims it when accept returns true. */
  const take = (re: string, kind: string, accept: (m: RegExpExecArray) => boolean) => {
    const rx = new RegExp(B + '(?:' + re + ')' + E, 'giu');
    for (let m = rx.exec(line); m; m = rx.exec(line)) {
      const s = m.index, e = s + m[0].length;
      if (free(s, e) && accept(m)) {
        hits.push({ start: s, end: e, kind });
        return true;
      }
    }
    return false;
  };

  let date: Date | null = null;
  let time: string | null = null;
  let recurrence: string | null = null;

  // Repeats come first: "every monday" is a repeat, not a date.
  take(`every (day|weekday|week|month|year|(\\d{1,3}) (days?|weeks?|months?|years?)|${FULL_DAYS})|daily|weekly|monthly|yearly`, 'recurrence', (m) => {
    const w = m[0].toLowerCase();
    const simple: Record<string, string> = { daily: 'every day', weekly: 'every week', monthly: 'every month', yearly: 'every year' };
    recurrence = simple[w] ?? w.replace(/\s+/g, ' ');
    const unit = m[1]?.toLowerCase();
    if (unit === 'weekday') {
      const wd = today.getDay();
      date = wd === 0 || wd === 6 ? weekday(today, 1, false) : today;
    } else if (unit && unit in WEEKDAYS) date = weekday(today, WEEKDAYS[unit], true);
    else date = today;
    return true;
  });

  if (!recurrence) {
    take('\\d{4}-\\d{2}-\\d{2}', 'date', (m) => {
      const [y, mo, d] = m[0].split('-').map(Number);
      const r = new Date(y, mo - 1, d);
      if (r.getMonth() !== mo - 1) return false;
      date = r;
      return true;
    }) ||
      take(`(?:on )?${MONTH} (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?`, 'date', (m) => {
        date = monthDate(today, MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), +m[2], m[3] ? +m[3] : undefined);
        return !!date;
      }) ||
      take(`(?:on )?(\\d{1,2})(?:st|nd|rd|th)? ${MONTH}(?: (\\d{4}))?`, 'date', (m) => {
        date = monthDate(today, MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), +m[1], m[3] ? +m[3] : undefined);
        return !!date;
      }) ||
      // No "tom" or "tod": in a task name they are far more often people ("Call Tom").
      take('today|tonight', 'date', () => ((date = today), true)) ||
      take('tomorrow|tmrw|tmr', 'date', () => ((date = addDays(today, 1)), true)) ||
      take('next week', 'date', () => ((date = weekday(today, 1, false)), true)) ||
      take('next weekend', 'date', () => ((date = addDays(weekday(today, 6, true), 7)), true)) ||
      take('(?:this )?weekend', 'date', () => ((date = weekday(today, 6, true)), true)) ||
      take('in (\\d{1,3}) (days?|weeks?|months?)', 'date', (m) => {
        const n = +m[1];
        const unit = m[2].toLowerCase();
        if (unit.startsWith('day')) date = addDays(today, n);
        else if (unit.startsWith('week')) date = addDays(today, 7 * n);
        else date = new Date(today.getFullYear(), today.getMonth() + n, today.getDate());
        return true;
      }) ||
      // "next fri" skips the coming one only when it is today; "on tue" and "monday" take the nearest.
      take(`(next|on|this) (${ANY_DAY})|(${FULL_DAYS})`, 'date', (m) => {
        const name = (m[2] ?? m[3]).toLowerCase();
        date = weekday(today, WEEKDAYS[name], m[1]?.toLowerCase() !== 'next');
        return true;
      });
  }

  // A bare "at 5" is left alone: 05:00 or 17:00 is a guess, so it needs am/pm or minutes.
  take('(?:(?:at|by) )?(\\d{1,2})(?::(\\d{2}))? ?(am|pm)|(?:(?:at|by) )?(\\d{1,2}):(\\d{2})', 'time', (m) => {
    time = m[1] ? clock(+m[1], m[2] ? +m[2] : 0, m[3]) : clock(+m[4], +m[5]);
    return !!time;
  });

  let priority: 1 | 2 | 3 | 4 | undefined;
  take('p([1-4])', 'priority', (m) => ((priority = +m[1] as 1 | 2 | 3 | 4), true));

  // #Project, matching the longest name so "#Trip to Lisbon" beats "#Trip"; then an optional /Section.
  let projectId: string | undefined;
  let sectionId: string | undefined;
  const lower = line.toLowerCase();
  const live = ctx.projects.filter((p) => !p.deleted_at && !p.archived).sort((a, b) => b.name.length - a.name.length);
  for (let i = lower.indexOf('#'); i >= 0 && !projectId; i = lower.indexOf('#', i + 1)) {
    if (i > 0 && !/\s/.test(line[i - 1])) continue;
    const p = live.find((p) => lower.startsWith(p.name.toLowerCase(), i + 1) && !/[\p{L}\p{N}_]/u.test(line[i + 1 + p.name.length] ?? ''));
    if (!p) continue;
    let end = i + 1 + p.name.length;
    if (line[end] === '/') {
      const secs = ctx.sections.filter((s) => s.project_id === p.id && !s.deleted_at).sort((a, b) => b.name.length - a.name.length);
      const s = secs.find((s) => lower.startsWith(s.name.toLowerCase(), end + 1) && !/[\p{L}\p{N}_]/u.test(line[end + 1 + s.name.length] ?? ''));
      if (s) {
        sectionId = s.id;
        end += 1 + s.name.length;
      }
    }
    if (!free(i, end)) continue;
    projectId = p.id;
    hits.push({ start: i, end, kind: 'project' });
  }

  // @labels: a word after "@" at the start of a word, so e-mail addresses stay text.
  const labels: { id?: string; name: string }[] = [];
  for (const m of line.matchAll(/(^|\s)@([^\s@#]+)/gu)) {
    const s = m.index! + m[1].length;
    const e = s + 1 + m[2].length;
    if (!free(s, e)) continue;
    const name = m[2];
    const known = ctx.labels.find((l) => !l.deleted_at && l.name.toLowerCase() === name.toLowerCase());
    if (!labels.some((l) => l.name.toLowerCase() === name.toLowerCase())) labels.push(known ? { id: known.id, name: known.name } : { name });
    hits.push({ start: s, end: e, kind: 'label' });
  }

  hits.sort((a, b) => a.start - b.start);
  let title = '';
  let at = 0;
  for (const h of hits) {
    title += line.slice(at, h.start);
    at = h.end;
  }
  title = (title + line.slice(at)).replace(/\s+/g, ' ').trim();

  const fields: QuickAddResult['fields'] = {};
  if (date || time) {
    const due: Due = { date: ymd(date ?? today) };
    if (time) due.time = time;
    fields.due = due;
  }
  if (recurrence) fields.recurrence = recurrence;
  if (priority) fields.priority = priority;
  if (projectId) fields.project_id = projectId;
  if (sectionId) fields.section_id = sectionId;
  if (labels.length) fields.labels = labels;

  const chips: QuickAddChip[] = hits.map((h) => ({ kind: h.kind, text: line.slice(h.start, h.end), start: h.start, end: h.end }));
  // A line that is nothing but keywords ("tomorrow p1") keeps its words as the name.
  return { title: title || line.trim(), fields, chips, unmatched: [] };
}
