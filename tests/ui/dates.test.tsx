import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import type { Task } from '../../src/api/types';
import { ConfirmHost, Toasts } from '../../src/components/Dialogs';
import { BulkBar } from '../../src/components/Keyboard';
import { Sidebar } from '../../src/components/Sidebar';
import { TaskItem } from '../../src/components/TaskItem';
import { addDays, todayYmd, ymd } from '../../src/lib/dates';
import { useStore } from '../../src/store/store';
import { CalendarView } from '../../src/views/Calendar';
import { $, render, task, type } from './helpers';

const today = todayYmd();
const tomorrow = ymd(addDays(new Date(), 1));
// No server: the device parses typed dates, and changes wait in the outbox.
const offline = () => ({ parse: () => Promise.reject(new Error('offline')), patch: () => new Promise(() => {}), comments: () => new Promise(() => {}) });
useStore.setState({ token: 'x', client: offline as never });
// jsdom cannot animate: the row's flash of a new date stays off, as with reduced motion.
globalThis.matchMedia = (() => ({ matches: true })) as never;

const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.startsWith(text))!;
const click = (text: string) => act(async () => button(text).click());
const get = (id: string) => useStore.getState().tasks.find((x) => x.id === id)!;
const facts = (id: string) => ({ due: get(id).due, recurrence: get(id).recurrence });
async function typeDate(text: string) {
  type('input.typed', text);
  await act(async () => void $('input.typed')!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
}

const three: Task[] = [
  task({ id: 'r', due: { date: '2030-03-01', time: '09:00' }, recurrence: 'every week' }),
  task({ id: 'p', due: { date: '2030-03-02' } }),
  task({ id: 'n' }),
];
const original = () => ['r', 'p', 'n'].map(facts);

async function bulk() {
  useStore.setState({ tasks: three, selected: new Set(['r', 'p', 'n']), bulkPop: null, toasts: [] });
  const remove = render(
    <>
      <BulkBar />
      <ConfirmHost />
      <Toasts />
    </>,
  );
  const before = original();
  await act(async () => useStore.setState({ bulkPop: 'date' }));
  return { remove, before };
}

test('a day for several tasks keeps their times and repeats, and can be undone', async () => {
  const { remove, before } = await bulk();
  await click('Tomorrow');
  assert.deepEqual(facts('r'), { due: { date: tomorrow, time: '09:00' }, recurrence: 'every week' });
  assert.deepEqual(facts('p'), { due: { date: tomorrow }, recurrence: null });
  assert.deepEqual(facts('n'), { due: { date: tomorrow }, recurrence: null });
  await click('Undo');
  assert.deepEqual(original(), before);
  remove();
});

test('a typed time or a picked repeat keeps each task its day', async () => {
  let { remove } = await bulk();
  await typeDate('17:00');
  assert.deepEqual(facts('r'), { due: { date: '2030-03-01', time: '17:00' }, recurrence: 'every week' });
  assert.deepEqual(facts('p'), { due: { date: '2030-03-02', time: '17:00' }, recurrence: null });
  assert.deepEqual(facts('n'), { due: { date: today, time: '17:00' }, recurrence: null });
  remove();

  ({ remove } = await bulk());
  await click('Repeat');
  await click('Every month');
  assert.deepEqual(facts('r'), { due: { date: '2030-03-01', time: '09:00' }, recurrence: 'every month' });
  assert.deepEqual(facts('p'), { due: { date: '2030-03-02' }, recurrence: 'every month' });
  assert.deepEqual(facts('n'), { due: { date: today }, recurrence: 'every month' });
  remove();
});

test('No date for several tasks asks before a repeat stops', async () => {
  const { remove, before } = await bulk();
  await click('No date');
  assert.ok($('[role="alertdialog"]'));
  assert.deepEqual(original(), before);
  await click('Clear date');
  for (const id of ['r', 'p', 'n']) assert.deepEqual(facts(id), { due: null, recurrence: null });
  await click('Undo');
  assert.deepEqual(original(), before);
  remove();
});

async function row(t: Task) {
  useStore.setState({ tasks: [t], selected: new Set(), toasts: [] });
  const Row = () => <TaskItem task={useStore((s) => s.tasks[0])} />;
  const remove = render(
    <>
      <Row />
      <ConfirmHost />
      <Toasts />
    </>,
  );
  await act(async () => $<HTMLButtonElement>('.hover-acts [aria-label="Date"]')!.click());
  return remove;
}

test('"No date" on a row can be undone', async () => {
  const remove = await row(task({ id: 'p', due: { date: '2030-03-02' } }));
  await click('No date');
  assert.equal(get('p').due, null);
  await click('Undo');
  assert.deepEqual(get('p').due, { date: '2030-03-02' });
  remove();
});

test('a typed date keeps the repeat unless it names another', async () => {
  let remove = await row(three[0]);
  await typeDate('tomorrow');
  assert.deepEqual(facts('r'), { due: { date: tomorrow }, recurrence: 'every week' });
  remove();
  remove = await row(three[0]);
  await typeDate('every day');
  assert.deepEqual(facts('r'), { due: { date: '2030-03-01', time: '09:00' }, recurrence: 'every day' });
  remove();
});

test('a typed time keeps the day of the task', async () => {
  const remove = await row(three[1]);
  await typeDate('23:00');
  assert.deepEqual(get('p').due, { date: '2030-03-02', time: '23:00' });
  remove();
});

test('a typed time only the server reads keeps the day too', async () => {
  const parse = (line: string) => Promise.resolve({ title: 'x', fields: { due: { date: tomorrow, time: '12:00' } }, chips: [{ kind: 'due', text: '', start: 2, end: line.length }], unmatched: [] });
  useStore.setState({ client: (() => ({ ...offline(), parse })) as never });
  let remove = await row(three[1]);
  await typeDate('noon');
  assert.deepEqual(get('p').due, { date: '2030-03-02', time: '12:00' });
  remove();
  ({ remove } = await bulk());
  await typeDate('noon');
  assert.deepEqual(['r', 'p', 'n'].map((id) => get(id).due), ['2030-03-01', '2030-03-02', today].map((date) => ({ date, time: '12:00' })));
  remove();
  useStore.setState({ client: offline as never });
});

test("a calendar plate can be dropped on the sidebar's Today", async () => {
  useStore.setState({ tasks: [task({ id: 'c', due: { date: tomorrow } })], selected: new Set(), sidebarOpen: true, view: { kind: 'calendar' }, toasts: [] });
  const remove = render(
    <>
      <Sidebar />
      <CalendarView />
    </>,
  );
  const data = new Map<string, string>();
  const dataTransfer = {
    setData: (k: string, v: string) => void data.set(k, v),
    getData: (k: string) => data.get(k) ?? '',
    get types() {
      return [...data.keys()];
    },
  };
  const drag = (el: Element, name: string) => act(() => void el.dispatchEvent(Object.assign(new window.Event(name, { bubbles: true, cancelable: true }), { dataTransfer })));
  const nav = [...document.querySelectorAll('.nav-item')].find((x) => x.textContent!.startsWith('Today'))!;
  drag($('.cal-task')!, 'dragstart');
  drag(nav, 'dragover');
  drag(nav, 'drop');
  assert.deepEqual(get('c').due, { date: today });
  remove();
});

test('a new date on a row says where it went; a time and a day picked in turn share one Undo', async () => {
  const remove = await row(three[1]);
  await click('Tomorrow');
  assert.match($('.toast')!.textContent!, /“.+” moved to Tomorrow/);
  await act(async () => {
    const { redateTask } = await import('../../src/lib/taskDrag');
    redateTask('p', { date: tomorrow, time: '10:00' }, null);
  });
  assert.equal(useStore.getState().toasts.length, 1);
  assert.match(useStore.getState().toasts[0].text, /Tomorrow 10:00/);
  await act(async () => useStore.getState().toasts[0].action!.run());
  assert.deepEqual(get('p').due, { date: '2030-03-02' });
  remove();
});

test('tasks completed one after another share one message and one Undo', async () => {
  useStore.setState({ tasks: ['a', 'b'].map((id) => task({ id, title: id.toUpperCase() })), toasts: [], pendingTasks: new Set() });
  await act(async () => void (await useStore.getState().toggleTask('a')));
  assert.equal(useStore.getState().toasts[0].text, '“A” completed');
  await act(async () => void (await useStore.getState().toggleTask('b')));
  assert.deepEqual(useStore.getState().toasts.map((x) => x.text), ['2 tasks completed']);
  act(() => void useStore.getState().toasts[0].action!.run());
  await act(async () => {});
  for (const id of ['a', 'b']) assert.equal(get(id).completed_at, null);
});

test('a deleted task comes back with its sub-tasks, a deleted label to its tasks', async () => {
  const label = { id: 'l', name: 'Errand', color: '#112233', position: 1, deleted_at: null, created_at: 1 };
  const all = [task({ id: 'a', section_id: 's', labels: ['l'] }), task({ id: 'kid', parent_id: 'a' })];
  useStore.setState({ tasks: all, labels: [label], toasts: [] });
  await act(async () => useStore.getState().deleteTask('a'));
  assert.equal(useStore.getState().tasks.length, 0);
  await act(async () => useStore.getState().toasts[0].action!.run());
  assert.deepEqual([get('a').section_id, get('kid').parent_id, get('a').deleted_at], ['s', 'a', null]);
  await act(async () => useStore.getState().deleteLabel('l'));
  assert.deepEqual(get('a').labels, []);
  await act(async () => useStore.getState().toasts.at(-1)!.action!.run());
  assert.deepEqual([useStore.getState().labels.map((x) => x.id), get('a').labels], [['l'], ['l']]);
  useStore.setState({ tasks: [], labels: [], toasts: [] });
});
