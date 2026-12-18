import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { newKey } from '../../src/api/client';
import type { Task } from '../../src/api/types';
import { adoptWidgetCompletions } from '../../src/lib/widget';
import { useStore } from '../../src/store/store';
import { SERVER, signedIn, ymd } from './helpers';

const state = useStore.getState;
const task = (id: string) => state().tasks.find((x) => x.id === id);
const create = (title: string, fields: Partial<Task> = {}) =>
  state().client().create<Task>('tasks', { title, ...fields }, newKey());

before(async () => {
  const client = await signedIn();
  await state().signIn(SERVER, client.token!);
});

test('a lost completion response advances a series only once', async (t) => {
  const daily = await create('Repeat once', { due: { date: ymd(0) }, recurrence: 'every day' });
  await state().refresh();
  const native = window.otNative!;
  const request = native.request;
  let patches = 0;
  t.mock.method(native, 'request', async (env: Parameters<typeof request>[0]) => {
    const response = await request(env);
    if (env.method === 'PATCH' && ++patches === 1) throw new Error('lost response');
    return response;
  });
  await state().toggleTask(daily.id);
  await state().flush();
  assert.equal(state().pending, 1);
  assert.equal(JSON.parse(localStorage.getItem('ot.outbox')!).ops[0].occurrence, ymd(0));
  await state().flush();
  assert.equal(patches, 1);
  assert.equal(state().pending, 0);
  assert.equal(task(daily.id)?.due?.date, ymd(1));
  assert.ok(!task(daily.id)?.completed_at);
  assert.equal((await state().client().tasks()).filter((x) => x.series_id === daily.id).length, 1);
});

test('bulk completion saves once and never reopens a child, including on Undo', async (t) => {
  const parent = await create('Parent');
  const child = await create('Child', { parent_id: parent.id });
  await state().refresh();
  const writes = t.mock.method(localStorage, 'setItem');
  await state().completeTasks([parent.id, child.id]);
  assert.deepEqual(writes.mock.calls.map((call) => call.arguments[0]), ['ot.outbox', 'ot.cache']);
  assert.equal(state().pending, 2);
  await state().flush();
  const remote = await state().client().tasks();
  for (const id of [parent.id, child.id]) assert.ok(remote.find((x) => x.id === id)?.completed_at);
  await state().toasts.at(-1)!.action!.run();
  await state().flush();
  for (const id of [parent.id, child.id]) assert.ok(!task(id)?.completed_at);
});

test('cache eviction retries a failed save and persistent failures warn until recovery', async (t) => {
  const item = await create('Storage');
  await state().refresh();
  const write = localStorage.setItem;
  let failures = 1;
  t.mock.method(localStorage, 'setItem', (key: string, value: string) => {
    if (key === 'ot.outbox' && failures-- > 0) throw new Error('quota');
    write(key, value);
  });
  const change = [{ id: item.id, patch: { title: 'Saved' } }];
  assert.equal(state().updateTasks(change), true);
  assert.equal(failures, -1);
  await state().flush();
  failures = 2;
  assert.equal(state().updateTasks(change), false);
  assert.ok(state().toasts.some((x) => x.text.includes('not saved')));
  assert.equal(localStorage.getItem('ot.cache'), null);
  await state().flush();
  assert.ok(!state().toasts.some((x) => x.text.includes('not saved')));
});

test('calendar copies can change or clear the date without moving the original', async () => {
  const due = { date: ymd(1), time: '10:30', tz: 'UTC' };
  const original = await create('Calendar copy', { due, recurrence: 'every day' });
  await state().refresh();
  await state().duplicateTask(original.id, { ...due, date: ymd(2) });
  await state().duplicateTask(original.id, null);
  await state().flush();
  const items = (await state().client().tasks()).filter(x => x.title === original.title);
  assert.equal(items.length, 3);
  assert.deepEqual(items.find(x => x.id === original.id)?.due, due);
  const scheduled = items.find(x => x.due?.date === ymd(2));
  assert.deepEqual(scheduled?.due, { ...due, date: ymd(2) });
  assert.equal(scheduled?.recurrence, original.recurrence);
  assert.ok(items.some(x => !x.due && !x.recurrence));
});

test('duplicate keeps the deadline and never persists historical ID mappings', async () => {
  const original = await create('Deadline', { deadline: ymd(5) });
  await state().refresh();
  await state().duplicateTask(original.id);
  await state().flush();
  assert.equal(state().tasks.find((x) => x.id !== original.id && x.title === original.title)?.deadline, ymd(5));
  assert.deepEqual(JSON.parse(localStorage.getItem('ot.outbox')!).idMap, {});
});

test('an estimate and a deadline set here reach the server, and a copy keeps them', async () => {
  await state().addTask({ title: 'Estimated', estimate_minutes: 45 });
  await state().flush();
  await state().refresh();
  const made = state().tasks.find((x) => x.title === 'Estimated')!;
  assert.equal(made.estimate_minutes, 45);
  state().updateTask(made.id, { estimate_minutes: 90, deadline: ymd(4) });
  await state().flush();
  const fromServer = await state().client().get<Task>(`/tasks/${made.id}`);
  assert.equal(fromServer.estimate_minutes, 90);
  assert.equal(fromServer.deadline, ymd(4));
  await state().duplicateTask(made.id);
  await state().flush();
  await state().refresh();
  assert.equal(state().tasks.filter((x) => x.title === 'Estimated' && x.estimate_minutes === 90).length, 2);
});

test('a failed restore lookup is recovered by the next pull', async (t) => {
  const item = await create('Restored');
  const client = state().client();
  await state().refresh();
  await client.remove('tasks', item.id);
  await state().pull();
  assert.ok(!task(item.id));
  await client.patch('tasks', item.id, { deleted_at: null });
  t.mock.method(client, 'getOne', async () => { throw new Error('lost connection'); }, { times: 1 });
  await state().pull();
  assert.equal(state().offline, true);
  await state().pull();
  assert.equal(task(item.id)?.title, item.title);
});

test('a full refresh cannot overwrite a write confirmed during the download', async (t) => {
  const item = await create('Before');
  await state().refresh();
  const client = state().client();
  const tasks = client.tasks.bind(client);
  t.mock.method(client, 'tasks', async () => {
    const stale = await tasks();
    await state().updateTask(item.id, { title: 'After' });
    await state().flush();
    return stale;
  }, { times: 1 });
  await state().refresh();
  assert.equal(task(item.id)?.title, 'After');
});

test('widget acknowledges only durable completions, leaving missing or stale tasks pending', async (t) => {
  const item = await create('Widget');
  const daily = await create('Widget daily', { due: { date: ymd(1) }, recurrence: 'every day' });
  await state().refresh();
  const saved = new Map<string, boolean>();
  const widget = {
    async claimPendingCompletions() {
      return { items: [{ id: 'missing' }, { id: daily.id, date: ymd(0) }, { id: item.id }] };
    },
    async finishCompletion(result: { id: string; saved: boolean }) { saved.set(result.id, result.saved); },
  };
  const write = localStorage.setItem;
  const mock = t.mock.method(localStorage, 'setItem', (key: string, value: string) => {
    if (key === 'ot.outbox') throw new Error('quota');
    write(key, value);
  });
  await adoptWidgetCompletions(widget);
  assert.equal(saved.get(item.id), false);
  mock.mock.restore();
  await state().flush();
  await adoptWidgetCompletions(widget);
  assert.equal(saved.get(item.id), true);
  assert.equal(saved.get('missing'), false);
  assert.equal(saved.get(daily.id), false);
  assert.ok(!task(daily.id)?.completed_at);
});

test('late refresh and write responses cannot restore signed-out data', async (t) => {
  const client = state().client();
  const item = state().tasks[0];
  const tasks = client.tasks.bind(client);
  t.mock.method(client, 'tasks', async () => {
    const result = await tasks();
    state().signOut();
    return result;
  }, { times: 1 });
  await state().refresh();
  assert.equal(state().tasks.length, 0);
  assert.equal(localStorage.getItem('ot.cache'), null);
  await state().signIn(SERVER, client.token!);
  const native = window.otNative!;
  const request = native.request;
  t.mock.method(native, 'request', async (env: Parameters<typeof request>[0]) => {
    const response = await request(env);
    if (env.method === 'PATCH') state().signOut();
    return response;
  });
  await state().updateTask(item.id, { priority: 2 });
  await state().flush();
  assert.equal(state().tasks.length, 0);
  assert.equal(localStorage.getItem('ot.cache'), null);
  assert.equal(state().pending, 1);
});
