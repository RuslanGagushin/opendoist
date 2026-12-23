import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { UpcomingView } from '../../src/views/Upcoming';
import { addDays, formatDay, ymd } from '../../src/lib/dates';
import { useStore } from '../../src/store/store';
import { $, render, task } from './helpers';

const day = (n: number) => ymd(addDays(new Date(), n));
const rows = () => document.querySelectorAll('.task').length;
const fill = () =>
  act(() => useStore.setState({ tasks: Array.from({ length: 300 }, (_, i) => task({ id: 't' + i, title: 'Task ' + i, position: i, due: { date: day(i % 7) } })) }));

test('a long Upcoming opens with its first rows, then shows every one', async () => {
  fill();
  const remove = render(<UpcomingView />);
  assert.equal(rows(), 60);
  for (let i = 0; i < 20 && rows() < 300; i++) await act(() => new Promise((r) => setTimeout(r, 50))); // a step at a time
  assert.equal(rows(), 300);
  assert.equal(document.querySelectorAll('[id^="day-"]').length, 35);
  remove();
});

test('picking a day that is not mounted yet mounts it at once', () => {
  fill();
  const remove = render(<UpcomingView />);
  assert.equal($('#day-' + day(6)), null);
  act(() => document.querySelectorAll<HTMLButtonElement>('.week-days button')[6].click());
  assert.ok($('#day-' + day(6)));
  assert.equal(rows(), 300);
  remove();
});

test('a long board opens with the top of each column, then shows every card', async () => {
  fill();
  act(() => useStore.setState({ projectLayout: { upcoming: 'board' } }));
  const remove = render(<UpcomingView />);
  assert.equal(rows(), 7 * 8);
  for (let i = 0; i < 20 && rows() < 300; i++) await act(() => new Promise((r) => setTimeout(r, 50)));
  assert.equal(rows(), 300);
  remove();
  act(() => useStore.setState({ projectLayout: {} }));
});

test('a kept formatter writes days as toLocaleDateString does', () => {
  for (let i = 0; i < 800; i += 13) {
    const d = addDays(new Date(2026, 0, 1), i);
    for (const o of [{ weekday: 'long' }, { day: 'numeric', month: 'short', year: 'numeric' }] as const) assert.equal(formatDay(d, o), d.toLocaleDateString('en-US', o));
  }
});
