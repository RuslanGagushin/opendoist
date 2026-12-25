// parseQuickAdd, line by line. "Today" is passed in, so the table means the same on any day.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuickAdd } from '../../src/lib/quickadd';
import type { Label, Project, QuickAddResult, Section } from '../../src/api/types';

const project = (id: string, name: string, more: Partial<Project> = {}): Project => ({
  id, name, color: '#000000', position: 1, archived: false, parent_id: null, deleted_at: null, created_at: 1, ...more,
});
const ctx = {
  projects: [project('work', 'Work'), project('trip', 'Trip'), project('lisbon', 'Trip to Lisbon'), project('old', 'Old', { archived: true })],
  sections: [{ id: 'later', project_id: 'work', name: 'Later', position: 1, deleted_at: null, created_at: 1 }] as Section[],
  labels: [{ id: 'l-home', name: 'Home', color: '#000000', deleted_at: null, created_at: 1 }] as unknown as Label[],
};

type Row = [line: string, title: string, fields: QuickAddResult['fields']];
const on = (date: string, time?: string) => ({ due: time ? { date, time } : { date } });

function check(now: Date, rows: Row[]) {
  for (const [line, title, fields] of rows) {
    const r = parseQuickAdd(line, ctx, now);
    assert.deepEqual({ title: r.title, fields: r.fields }, { title, fields }, line);
  }
}

const FRIDAY = new Date(2026, 11, 25, 10, 0); // Friday, 25 December 2026

test('dates, over the turn of the year too', () => {
  check(FRIDAY, [
    ['Pay today', 'Pay', on('2026-12-25')],
    ['Pay tonight', 'Pay', on('2026-12-25')],
    ['Pay tomorrow', 'Pay', on('2026-12-26')],
    ['Pay tmr', 'Pay', on('2026-12-26')],
    ['Pay next week', 'Pay', on('2026-12-28')],
    ['Pay this weekend', 'Pay', on('2026-12-26')],
    ['Pay next weekend', 'Pay', on('2027-01-02')],
    ['Pay in 3 days', 'Pay', on('2026-12-28')],
    ['Pay in 1 week', 'Pay', on('2027-01-01')],
    ['Pay in 2 months', 'Pay', on('2027-02-25')],
    ['Pay Dec 31', 'Pay', on('2026-12-31')],
    ['Pay Jan 5', 'Pay', on('2027-01-05')],
    ['Pay Dec 5', 'Pay', on('2027-12-05')],
    ['Pay on 5 December 2027', 'Pay', on('2027-12-05')],
    ['Pay Dec 5, 2026', 'Pay', on('2026-12-05')],
    ['Pay 2027-03-01', 'Pay', on('2027-03-01')],
    ['Pay Feb 30', 'Pay Feb 30', {}],
    ['Pay 2027-02-30', 'Pay 2027-02-30', {}],
  ]);
});

test('a 29 February that has passed does not slide into March', () => {
  check(new Date(2028, 1, 1), [['Pay Feb 29', 'Pay', on('2028-02-29')]]);
  check(new Date(2028, 2, 1), [['Pay Feb 29', 'Pay Feb 29', {}]]);
});

test('weekdays', () => {
  check(FRIDAY, [
    ['Call friday', 'Call', on('2026-12-25')],
    ['Call this fri', 'Call', on('2026-12-25')],
    ['Call next friday', 'Call', on('2027-01-01')],
    ['Call monday', 'Call', on('2026-12-28')],
    ['Call next mon', 'Call', on('2026-12-28')],
    ['Call on tue', 'Call', on('2026-12-29')],
    ['The cat sat', 'The cat sat', {}], // a short name alone is a word
  ]);
});

test('times', () => {
  check(FRIDAY, [
    ['Ring 5pm', 'Ring', on('2026-12-25', '17:00')],
    ['Ring at 5:30 pm', 'Ring', on('2026-12-25', '17:30')],
    ['Ring at 9:15', 'Ring', on('2026-12-25', '09:15')],
    ['Ring 17:00', 'Ring', on('2026-12-25', '17:00')],
    ['Ring 12am', 'Ring', on('2026-12-25', '00:00')],
    ['Ring 12pm', 'Ring', on('2026-12-25', '12:00')],
    ['Ring tomorrow 8am', 'Ring', on('2026-12-26', '08:00')],
    ['Ring at 5', 'Ring at 5', {}],
    ['Ring 25:00', 'Ring 25:00', {}],
    ['Ring 13pm', 'Ring 13pm', {}],
  ]);
});

test('repeats', () => {
  check(FRIDAY, [
    ['Run every day', 'Run', { ...on('2026-12-25'), recurrence: 'every day' }],
    ['Run daily 7am', 'Run', { ...on('2026-12-25', '07:00'), recurrence: 'every day' }],
    ['Run weekly', 'Run', { ...on('2026-12-25'), recurrence: 'every week' }],
    ['Run monthly', 'Run', { ...on('2026-12-25'), recurrence: 'every month' }],
    ['Run yearly', 'Run', { ...on('2026-12-25'), recurrence: 'every year' }],
    ['Run Every Monday', 'Run', { ...on('2026-12-28'), recurrence: 'every monday' }],
    ['Run every friday', 'Run', { ...on('2026-12-25'), recurrence: 'every friday' }],
    ['Run every 3 days', 'Run', { ...on('2026-12-25'), recurrence: 'every 3 days' }],
    ['Run every weekday', 'Run', { ...on('2026-12-25'), recurrence: 'every weekday' }],
  ]);
  check(new Date(2026, 11, 26), [['Run every weekday', 'Run', { ...on('2026-12-28'), recurrence: 'every weekday' }]]);
});

test('priority, labels, project and section', () => {
  check(FRIDAY, [
    ['Fix p1', 'Fix', { priority: 1 }],
    ['Fix P4 now', 'Fix now', { priority: 4 }],
    ['Fix p5 in mp4', 'Fix p5 in mp4', {}],
    ['Fix @home @Home @new', 'Fix', { labels: [{ id: 'l-home', name: 'Home' }, { name: 'new' }] }],
    ['Write to a@b.test', 'Write to a@b.test', {}],
    ['Fix #work', 'Fix', { project_id: 'work' }],
    ['Fix #Work/Later', 'Fix', { project_id: 'work', section_id: 'later' }],
    ['Fix #Work/Nowhere', 'Fix /Nowhere', { project_id: 'work' }],
    ['Book #Trip to Lisbon', 'Book', { project_id: 'lisbon' }],
    ['Book #Trip', 'Book', { project_id: 'trip' }],
    ['Fix #Workshop', 'Fix #Workshop', {}],
    ['Fix #Old', 'Fix #Old', {}],
    ['Learn C#Work', 'Learn C#Work', {}],
    ['Fix tomorrow 5pm p2 @home #Work', 'Fix', { ...on('2026-12-26', '17:00'), priority: 2, project_id: 'work', labels: [{ id: 'l-home', name: 'Home' }] }],
  ]);
});

test('text without markup stays as typed', () => {
  check(FRIDAY, [
    ['Buy milk and bread', 'Buy milk and bread', {}],
    ['Call Tom about the mayday todayish plan', 'Call Tom about the mayday todayish plan', {}],
    ['  Buy   milk ', 'Buy milk', {}],
    ['tomorrow p1', 'tomorrow p1', { ...on('2026-12-26'), priority: 1 }], // nothing but keywords: the words are the name
  ]);
});
