import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task, Reminder } from '../../src/api/types';
import { upcomingReminders } from '../../src/lib/reminders';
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
