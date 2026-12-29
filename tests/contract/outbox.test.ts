import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { newKey, OpenDoistClient } from '../../src/api/client';
import type { Project, Reminder, Section, Task } from '../../src/api/types';
import { copyOnDrop, dragIds, laterChoices, moveBoardTasks, moveTasksToProject, moveTasksToToday, taskDragOver, TASK_TYPE, toSomeday } from '../../src/lib/taskDrag';
import { adoptWidgetCompletions } from '../../src/lib/widget';
import { awayTasks, useStore, viewFromHash } from '../../src/store/store';
import { EMAIL, PASSWORD, SERVER, signedIn, until, ymd } from './helpers';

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

test('copying a selection to Today preserves each time, timezone and all-day status', async () => {
  const originals = await Promise.all([
    create('Morning copy', { due: { date: ymd(2), time: '10:00', tz: 'UTC' } }),
    create('Evening copy', { due: { date: ymd(3), time: '17:00' } }),
    create('All day copy'),
  ]);
  await state().refresh();
  moveTasksToToday(originals.map((x) => x.id), true);
  await state().flush();
  await state().refresh();
  for (const x of originals) {
    const copies = state().tasks.filter((y) => y.title === x.title && y.id !== x.id);
    assert.equal(copies.length, 1);
    assert.deepEqual(copies[0].due, { ...x.due, date: ymd(0) });
    assert.deepEqual(task(x.id)?.due, x.due);
  }
});

test('Away includes scheduled children even when their parent is outside the interval', async () => {
  const parent = await create('Away parent', { due: { date: ymd(5) } });
  const child = await create('Away child', { parent_id: parent.id, due: { date: ymd(1) } });
  const rows = [parent, child, { ...child, id: 'done', completed_at: Date.now() }];
  assert.deepEqual(awayTasks(rows, [], ymd(1), ymd(1)), [child]);
  assert.deepEqual(awayTasks(rows, [], ymd(1), ymd(5)), [parent, child]);
});

function dragEvent(id: string, altKey = true) {
  return {
    altKey, preventDefault() {},
    dataTransfer: { types: [TASK_TYPE], getData: (type: string) => type === TASK_TYPE ? id : '' },
  } as unknown as React.DragEvent;
}

test('board moves carry the selection across dates and sections, preserving each time', async () => {
  const c = state().client();
  const p = await c.create<Project>('projects', { name: 'Board moves' }, newKey());
  const section = await c.create<Section>('sections', { name: 'Destination', project_id: p.id }, newKey());
  const a = await create('Timed card', { project_id: p.id, due: { date: ymd(1), time: '10:00', tz: 'UTC' } });
  const b = await create('All day card', { project_id: p.id, due: { date: ymd(2) } });
  await state().refresh();
  const ids = [a.id, b.id];
  state().set({ selected: new Set(ids) });
  assert.deepEqual(dragIds('other'), ['other']);
  moveBoardTasks(dragIds(a.id), { date: ymd(4) });
  assert.equal(state().selected.size, 0);
  state().set({ selected: new Set(ids) });
  moveBoardTasks(dragIds(b.id), { section_id: section.id });
  assert.equal(state().selected.size, 0);
  await state().flush();
  await state().refresh();
  for (const x of [a, b]) {
    assert.deepEqual(task(x.id)?.due, { ...x.due, date: ymd(4) });
    assert.equal(task(x.id)?.section_id, section.id);
  }
});

test('Alt copies to a board day, a board section and a manual list position without moving the source', async () => {
  const c = state().client();
  const p = await c.create<Project>('projects', { name: 'Drop targets' }, newKey());
  const section = await c.create<Section>('sections', { name: 'Target', project_id: p.id }, newKey());
  const target = { project_id: p.id, section_id: section.id };
  const row = await create('Insert before', { ...target, position: 5000 });
  const x = await create('Drag source', { project_id: p.id, due: { date: ymd(2), time: '14:00' } });
  await state().refresh();
  const e = dragEvent(x.id);
  assert.ok(taskDragOver(e));
  assert.equal(e.dataTransfer.dropEffect, 'copy');
  assert.equal(copyOnDrop(dragEvent(x.id, false), target), false);
  assert.ok(copyOnDrop(e, { date: ymd(4) }));
  assert.ok(copyOnDrop(e, { ...target, rows: [row] }));
  assert.ok(copyOnDrop(e, { ...target, rows: [row], before: row.id }));
  await state().flush();
  await state().refresh();
  assert.deepEqual(task(x.id)?.due, x.due);
  assert.ok(!task(x.id)?.section_id);
  const copies = state().tasks.filter((y) => y.title === x.title && y.id !== x.id);
  assert.equal(copies.length, 3);
  assert.deepEqual(copies.find((y) => !y.section_id)?.due, { date: ymd(4), time: '14:00' });
  const placed = copies.filter((y) => y.section_id === section.id);
  assert.ok(placed.some((y) => y.position < row.position));
  assert.ok(placed.some((y) => y.position > row.position));
});

test('dropping on the current project detaches section tasks and children, with undo', async () => {
  const c = state().client();
  const p = await c.create<Project>('projects', { name: 'Same project' }, newKey());
  const s = await c.create<Section>('sections', { name: 'Source', project_id: p.id }, newKey());
  const row = await create('Section task', { project_id: p.id, section_id: s.id });
  const parent = await create('Root task', { project_id: p.id });
  const child = await create('Nested task', { project_id: p.id, parent_id: parent.id });
  await state().refresh();
  moveTasksToProject([row.id, child.id], p.id);
  const undo = state().toasts.at(-1)!.action!;
  await state().flush();
  await state().refresh();
  assert.ok(!task(row.id)!.section_id);
  assert.ok(!task(child.id)!.parent_id);
  assert.equal(task(child.id)!.project_id, p.id);
  undo.run();
  await state().flush();
  await state().refresh();
  assert.equal(task(row.id)!.section_id, s.id);
  assert.equal(task(child.id)!.parent_id, parent.id);
});

test('Next month clamps only to the last available day', () => {
  const next = (year: number, month: number, day: number) =>
    laterChoices(new Date(year, month - 1, day)).find((x) => x.key === 'month')!.date;
  assert.equal(next(2027, 1, 31), '2027-02-28');
  assert.equal(next(2028, 1, 31), '2028-02-29');
  assert.equal(next(2027, 3, 31), '2027-04-30');
  assert.equal(next(2027, 12, 31), '2028-01-31');
});

test('Someday only removes a recurrence after confirmation', async () => {
  const x = await create('Someday repeat', { due: { date: ymd(2) }, recurrence: 'every day' });
  await state().refresh();
  const labels = state().labels;
  await toSomeday([x.id], async () => false);
  assert.equal(task(x.id)!.recurrence, x.recurrence);
  assert.deepEqual(task(x.id)!.due, x.due);
  assert.deepEqual(state().labels, labels);
  await toSomeday([x.id], async () => true);
  const undo = state().toasts.at(-1)!.action!;
  await state().flush();
  await state().refresh();
  assert.ok(!task(x.id)!.due && !task(x.id)!.recurrence);
  assert.ok(task(x.id)!.labels.includes(state().labels.find((l) => l.name === 'someday')!.id));
  undo.run();
  await state().flush();
  await state().refresh();
  assert.deepEqual(task(x.id)!.due, x.due);
  assert.equal(task(x.id)!.recurrence, x.recurrence);
  assert.deepEqual(task(x.id)!.labels ?? [], []);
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

test('sign in again after the sign-out above', async () => {
  const client = await signedIn();
  await state().signIn(SERVER, client.token!);
});

test('Undo of a recurring completion restores the date and removes its record, offline too', async (t) => {
  for (const offline of [false, true]) {
    const daily = await create('Undo daily ' + offline, { due: { date: ymd(0), time: '10:00' }, recurrence: 'every day' });
    await state().refresh();
    const native = window.otNative!;
    const request = native.request;
    let down = offline;
    const mock = t.mock.method(native, 'request', async (env: Parameters<typeof request>[0]) => {
      if (down) throw new Error('offline');
      return request(env);
    });
    await state().completeTasks([daily.id]);
    await state().flush();
    await state().toasts.at(-1)!.action!.run();
    assert.equal(task(daily.id)?.due?.date, ymd(0), 'the date comes back at once');
    down = false;
    await state().flush();
    assert.equal(state().pending, 0);
    const remote = await state().client().tasks();
    assert.equal(remote.find((x) => x.id === daily.id)?.due?.date, ymd(0));
    assert.ok(!remote.some((x) => x.series_id === daily.id), 'no completion record is left');
    mock.mock.restore();
  }
});

test('a refused write is refreshed even when the next write has to wait for the network', async (t) => {
  const a = await create('Refused');
  const b = await create('Waiting');
  await state().refresh();
  const native = window.otNative!;
  const request = native.request;
  let patches = 0;
  t.mock.method(native, 'request', async (env: Parameters<typeof request>[0]) => {
    if (env.method === 'PATCH' && ++patches === 1) return { status: 422, headers: {}, body: '{"error":{"code":"invalid_input","message":"invalid"}}' };
    if (env.method === 'PATCH' && patches === 2) throw new Error('offline');
    return request(env);
  });
  await state().updateTask(a.id, { title: 'Never saved' });
  await state().updateTask(b.id, { title: 'Saved later' });
  await state().flush();
  assert.equal(state().pending, 1);
  await state().flush();
  assert.equal(state().pending, 0);
  assert.ok(await until(() => task(a.id)?.title === 'Refused'));
  assert.equal(task(b.id)?.title, 'Saved later');
});

test('tasks and sections of a refused project are not filed under an id the server does not know', async (t) => {
  const moved = await create('Moved into the refused project');
  await state().refresh();
  const native = window.otNative!;
  const request = native.request;
  let refused = 0;
  const mock = t.mock.method(native, 'request', async (env: Parameters<typeof request>[0]) => {
    if (env.method === 'POST' && env.url.endsWith('/projects') && !refused++) return { status: 422, headers: {}, body: '{"error":{"code":"x","message":"refused"}}' };
    if (!refused) throw new Error('offline');
    return request(env);
  });
  const project = await state().addProject({ name: 'Refused', color: '#64748b', parent_id: null });
  await state().addSection(project!.id, 'Refused section');
  const section = state().sections.find((x) => x.name === 'Refused section')!;
  await state().addTask({ title: 'Kept in the Inbox', project_id: project!.id, section_id: section.id });
  await state().updateTask(moved.id, { project_id: project!.id, section_id: null, parent_id: null });
  assert.ok(await until(() => state().pending === 0));
  await state().refresh();
  mock.mock.restore();
  const all = await state().client().tasks();
  assert.equal(all.find((x) => x.title === 'Kept in the Inbox')?.project_id ?? null, null);
  assert.equal(all.find((x) => x.title === 'Kept in the Inbox')?.section_id ?? null, null);
  assert.equal(all.find((x) => x.id === moved.id)?.project_id ?? null, moved.project_id ?? null);
  assert.ok(!JSON.stringify([all, state().tasks, state().sections, state().projects]).includes('tmp:'));
});

test('a change the server keeps failing on can be skipped, and the ones behind it go', async (t) => {
  const native = window.otNative!;
  const request = native.request;
  let healthy = false;
  t.mock.method(native, 'request', async (env: Parameters<typeof request>[0]) => {
    if (env.body?.includes('Poison')) return { status: 500, headers: {}, body: '' };
    if (env.url.endsWith('/health') && !healthy) return { status: 502, headers: {}, body: '' };
    return request(env);
  });
  await state().addTask({ title: 'Poison' });
  await state().addTask({ title: 'Behind it' });
  for (let i = 0; i < 4; i++) await state().flush();
  assert.equal(state().stuck, null); // the whole server is down: nothing to blame the change for
  healthy = true;
  await state().flush();
  assert.equal(state().stuck?.text, 'Poison');
  assert.equal(state().pending, 2);
  await state().skipStuck();
  assert.equal(state().stuck, null);
  assert.equal(state().pending, 0);
  assert.ok(!state().tasks.some((x) => x.title === 'Poison'));
  assert.ok((await state().client().tasks()).some((x) => x.title === 'Behind it'));
});

test('logging out revokes the token this app made, and leaves a pasted one alone', async () => {
  const client = await signedIn();
  await client.revokeOwnToken();
  await assert.rejects(client.me(), { status: 401 });
  await client.revokeOwnToken(); // already gone: nothing to do

  const login = await client.call('/auth/login', { method: 'POST', body: { email: EMAIL, password: PASSWORD }, token: null });
  const cookie = login.headers['set-cookie'].split('\n').map((c) => c.split(';')[0]).join('; ');
  const made = await client.call<{ secret: string }>('/tokens', { method: 'POST', body: { name: 'my script', scope: 'full' }, token: null, cookie });
  const pasted = new OpenDoistClient(SERVER, made.data.secret);
  await pasted.revokeOwnToken();
  assert.ok((await pasted.me()).user);
});

test('a failed reminder download keeps the cached reminders and is retried', async (t) => {
  const item = await create('Reminded', { due: { date: ymd(1), time: '10:00' } });
  const r = await state().client().create<Reminder>('reminders', { task_id: item.id, kind: 'relative', offset_minutes: 0 }, newKey());
  await state().refresh();
  assert.ok(state().reminders.some((x) => x.id === r.id));
  const native = window.otNative!;
  const request = native.request;
  const mock = t.mock.method(native, 'request', async (env: Parameters<typeof request>[0]) => {
    if (new URL(env.url).pathname.endsWith('/reminders')) return { status: 503, headers: {}, body: '{}' };
    return request(env);
  });
  await state().refresh();
  assert.equal(state().offline, true);
  assert.ok(state().reminders.some((x) => x.id === r.id));
  mock.mock.restore();
  await state().pull();
  assert.equal(state().offline, false);
  assert.ok(state().reminders.some((x) => x.id === r.id));
});

test('with keep_open_subtasks a completed parent leaves its open children open', async () => {
  const parent = await create('Kept parent');
  const child = await create('Kept child', { parent_id: parent.id });
  await state().refresh();
  useStore.setState({ keepOpenSubtasks: true });
  try {
    await state().completeTasks([parent.id]);
    await state().flush();
    assert.ok(task(parent.id)?.completed_at);
    assert.ok(!task(child.id)?.completed_at);
  } finally {
    useStore.setState({ keepOpenSubtasks: false });
  }
});

test('a malformed link opens Today instead of failing', () => {
  location.hash = '#/search/50%';
  try {
    assert.deepEqual(viewFromHash(), { kind: 'today' });
  } finally {
    location.hash = '';
  }
});

test('Undo brings back a deleted task, section and project with everything in them', async () => {
  const c = state().client();
  const p = await c.create<Project>('projects', { name: 'To delete' }, newKey());
  const s = await c.create<Section>('sections', { name: 'Part', project_id: p.id }, newKey());
  const parent = await create('Parent back', { project_id: p.id, section_id: s.id });
  const child = await create('Child back', { project_id: p.id, section_id: s.id, parent_id: parent.id });
  const done = await create('Done back', { project_id: p.id, section_id: s.id });
  await c.patch('tasks', done.id, { completed_at: Date.now() });
  await state().refresh();
  for (const remove of [() => state().deleteTask(parent.id), () => state().deleteSection(s.id), () => state().deleteProject(p.id)]) {
    await remove();
    await state().flush();
    assert.ok(!task(parent.id));
    await state().toasts.at(-1)!.action!.run();
    await state().flush();
    await state().refresh();
    assert.ok(state().projects.some((x) => x.id === p.id));
    assert.ok(state().sections.some((x) => x.id === s.id));
    for (const x of [parent, child, done]) assert.deepEqual([x.title, task(x.id)?.project_id, task(x.id)?.section_id], [x.title, p.id, s.id]);
    assert.equal(task(child.id)!.parent_id, parent.id);
    assert.ok(task(done.id)!.completed_at);
  }
});
