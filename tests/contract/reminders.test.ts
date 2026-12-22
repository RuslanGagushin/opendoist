import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task, Reminder } from '../../src/api/types';
import { fireAt, upcomingReminders } from '../../src/lib/reminders';
import { ymd } from './helpers';

const day = ymd(2);
const task = { id: 'tmp:offline', title: 'Meeting', due: { date: day, time: '10:00' } } as Task;
const atTen = new Date(day + 'T10:00:00').getTime();

test('automatic reminders use local time and follow unsynced changes', () => {
  assert.equal(upcomingReminders([], [task])[0].fireAt, atTen);
  for (const minutes of [5, 10, 15, 30, 60]) {
    assert.equal(upcomingReminders([], [task], 7, minutes)[0].fireAt, atTen - minutes * 60_000);
  }
  const moved = { ...task, due: { date: day, time: '11:00' } };
  assert.equal(upcomingReminders([], [moved])[0].fireAt, atTen + 3600_000);
  assert.deepEqual(upcomingReminders([], [task], 7, -1), []);
  for (const patch of [{ due: null }, { due: { date: day } }, { deleted_at: 1 }, { completed_at: 1 }, { skipped: true }]) {
    assert.deepEqual(upcomingReminders([], [{ ...task, ...patch }]), []);
  }
});

test('manual reminders win ties and remain independent of the automatic setting', () => {
  const manual = { id: 'tmp:manual', task_id: task.id, kind: 'relative', offset_minutes: -15 } as Reminder;
  const ids = (minutes: number) => upcomingReminders([manual], [task], 7, minutes).map((item) => item.id);
  assert.deepEqual(ids(15), [manual.id]);
  assert.deepEqual(ids(-1), [manual.id]);
  assert.deepEqual(ids(0), [manual.id, 'auto:' + task.id]);
  const exact = { ...manual, kind: 'absolute' as const, fire_at: atTen };
  assert.deepEqual(upcomingReminders([exact], [task]).map((item) => item.id), [manual.id]);
});

test('a time in a named zone fires at that zone\'s hour, whatever this device\'s zone', () => {
  const zoned = { ...task, due: { date: day, time: '10:00', tz: 'Asia/Colombo' } } as Task;
  const instant = Date.parse(day + 'T04:30:00Z');
  assert.equal(upcomingReminders([], [zoned])[0].fireAt, instant);
  const relative = { id: 'r', task_id: task.id, kind: 'relative', offset_minutes: -15 } as Reminder;
  assert.equal(fireAt(relative, zoned), instant - 15 * 60_000);
  // Across a DST change: New York is UTC-4 in July.
  assert.equal(fireAt(relative, { ...task, due: { date: '2027-07-01', time: '09:00', tz: 'America/New_York' } } as Task), Date.parse('2027-07-01T12:45:00Z'));
});

test('a reminder tied to a date that was removed does not fire at its old time', () => {
  const stale = { id: 'r', task_id: task.id, fire_at: atTen, offset_minutes: 0 } as Reminder;
  assert.equal(fireAt({ ...stale, kind: 'relative' }, { ...task, due: null } as Task), null);
  assert.equal(fireAt({ ...stale, kind: 'deadline' }, task), null);
  assert.equal(fireAt({ ...stale, kind: 'absolute' }, task), atTen);
});

test('a reminder just due stays on the list while it can still be shown', () => {
  const ago = (min: number) => ({ id: 'r' + min, task_id: task.id, kind: 'absolute', fire_at: Date.now() - min * 60_000 }) as Reminder;
  const past = [ago(1), ago(400)];
  assert.deepEqual(upcomingReminders(past, [task], 7, -1), []);
  assert.deepEqual(upcomingReminders(past, [task], 7, -1, 6 * 3600_000).map((r) => r.id), ['r1']);
});
