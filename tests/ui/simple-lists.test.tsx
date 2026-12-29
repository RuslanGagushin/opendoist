import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { act } from 'react';
import { TaskDetail } from '../../src/components/TaskDetail';
import { todayYmd } from '../../src/lib/dates';
import { useStore } from '../../src/store/store';
import { TodayView } from '../../src/views/Today';
import { $, render, task } from './helpers';

const today = todayYmd();
const tasks = [
  task({ id: 'late', title: 'Late', priority: 1, due: { date: '2020-01-01' } }),
  task({ id: 'top', title: 'Top', priority: 2, due: { date: today, time: '23:59' }, labels: ['l1'] }),
  task({ id: 'sub', title: 'Sub', parent_id: 'top' }),
  task({ id: 'done', title: 'Done today', completed_at: Date.now(), due: { date: today } }),
  task({ id: 'old', title: 'Done long ago', completed_at: 1 }),
];
const start = (simple: boolean) => {
  localStorage.clear();
  useStore.setState({ token: 'x', simple, tasks, projects: [], detailTaskId: null, labels: [{ id: 'l1', name: 'focus', color: '#f00', position: 1 } as never] });
};
const texts = (sel: string) => [...document.querySelectorAll(sel)].map((el) => el.textContent);
const fold = (name: string) => act(() => $(`.section-h .collapser[aria-label$=" ${name}"]`)!.click());

afterEach(() => useStore.setState({ simple: false, tasks: [], labels: [], detailTaskId: null }));

test("simple mode's Today folds its groups, remembers it and lists what was done today", () => {
  start(true);
  let remove = render(<TodayView />);
  assert.deepEqual(texts('.section-h h2'), ['Overdue 1', 'Today 1', 'Done 1']);
  assert.deepEqual(texts('.task .title'), ['Late', 'Top', 'Sub', 'Done today']);

  fold('Overdue');
  fold('Done');
  assert.deepEqual(texts('.task .title'), ['Top', 'Sub']);
  remove();
  remove = render(<TodayView />);
  assert.deepEqual(texts('.task .title'), ['Top', 'Sub']);

  // the arrow and the ← key both fold a task's sub-tasks
  act(() => $('.task .tree')!.click());
  assert.deepEqual(texts('.task .title'), ['Top']);
  act(() => void $('.task .title')!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  assert.deepEqual(texts('.task .title'), ['Top', 'Sub']);
  remove();
});

test('without simple mode Today has no arrows, no Done group and no folded rows', () => {
  start(false);
  localStorage.setItem('ot.c.today.overdue', '1');
  const remove = render(<TodayView />);
  assert.deepEqual(texts('.section-h h2'), ['Overdue 1', 'Today 1']);
  assert.deepEqual(texts('.task .title'), ['Late', 'Top']);
  assert.equal($('.section-h .collapser'), null);
  assert.equal($('.plate'), null);
  assert.equal($('.task .row-time')!.textContent, '23:59');
  remove();
});

test("simple mode's rows have one plate for the date and the time, after the labels", () => {
  start(true);
  const remove = render(<TodayView />);
  const late = $('[data-task-id=late] .plate')!;
  assert.equal(late.className, 'plate overdue');
  assert.match(late.textContent!, /overdue/i); // red says it only to the eye
  const top = $('[data-task-id=top] .plate')!;
  assert.equal(top.textContent, '23:59');
  assert.equal(top.previousElementSibling!.textContent, 'focus');
  assert.equal($('.row-time:not([title])'), null);
  remove();
});

test("simple mode's panel has every property as a line, once, and can still delete", () => {
  start(true);
  act(() => useStore.setState({ detailTaskId: 'top' }));
  const remove = render(<TaskDetail />);
  assert.deepEqual(texts('.props .k'), ['Date', 'Priority', 'Project', 'Labels', 'Deadline', 'Estimate', 'Reminders']);
  assert.equal($('.detail-due'), null);
  assert.equal($('.detail-f'), null);
  assert.ok($('.detail-h [aria-label=Delete]'));

  act(() => useStore.setState({ simple: false }));
  assert.equal($('.props'), null);
  assert.ok($('.detail-due') && $('.detail-f [aria-label=Delete]'));
  assert.equal(document.querySelectorAll('.prop').length, 7);
  remove();
});
