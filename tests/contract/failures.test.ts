// What the outbox does when an answer is not OpenTodo's (a proxy, a Wi-Fi sign-in page), when
// OpenTodo refuses a change, and when a new item gets its server id.
import assert from 'node:assert/strict';
import { before, test, type TestContext } from 'node:test';
import { newKey } from '../../src/api/client';
import type { RawRequest, RawResponse, StreamMessage } from '../../src/api/transport';
import type { Task } from '../../src/api/types';
import { startLive } from '../../src/lib/live';
import { moveTasksToToday } from '../../src/lib/taskDrag';
import { currentId, useStore } from '../../src/store/store';
import { SERVER, signedIn, ymd } from './helpers';

const state = useStore.getState;
const task = (id: string) => state().tasks.find((x) => x.id === id);
const create = (title: string, fields: Partial<Task> = {}) =>
  state().client().create<Task>('tasks', { title, ...fields }, newKey());
let token: string;

before(async () => {
  token = (await signedIn()).token!;
  await state().signIn(SERVER, token);
});

/** Answer the requests `answer` returns something for in its place; returns restore(). */
function intercept(t: TestContext, answer: (env: RawRequest) => RawResponse | undefined) {
  const native = window.otNative!;
  const request = native.request;
  const mock = t.mock.method(native, 'request', async (env: RawRequest) => answer(env) ?? request(env));
  return () => mock.mock.restore();
}
const res = (status: number, body = ''): RawResponse => ({ status, headers: {}, body });
const PAGE = '<!DOCTYPE html><title>Sign in to the network</title>';
const refusal = (status: number, code = 'invalid_input') => res(status, JSON.stringify({ error: { code, message: 'refused here' } }));
const writes = (env: RawRequest) => env.method !== 'GET' && !env.url.endsWith('/sync');

const FOREIGN: [string, RawResponse][] = [
  ['a redirect', res(302)],
  ['a browser redirect it may not follow', res(0)],
  ['a proxy 403 page', res(403, PAGE)],
  ['a proxy 404 page', res(404, PAGE)],
  ['a bare 405', res(405)],
  ['someone else’s 401', res(401, PAGE)],
  ['a sign-in page with 200', res(200, PAGE)],
  ['429', res(429)],
  ['408', res(408)],
];

for (const [name, answer] of FOREIGN) {
  test(`${name} drops nothing: creates, changes and deletes wait and are sent later`, async (t) => {
    const changed = await create('Changed ' + name);
    const deleted = await create('Deleted ' + name);
    await state().refresh();
    const restore = intercept(t, () => answer);
    await state().addTask({ title: 'Made ' + name });
    await state().updateTask(changed.id, { priority: 1 });
    await state().deleteTask(deleted.id);
    await state().flush();
    await state().flush();
    assert.equal(state().pending, 3);
    assert.equal(state().offline, true);
    assert.equal(state().token, token, 'still signed in');
    assert.equal(state().stuck, null, 'nothing to skip while the whole server is out of reach');
    // Reading through the same thing loses nothing either.
    await state().pull();
    await state().refresh();
    assert.equal(state().token, token);
    assert.ok(task(changed.id));
    restore();
    await state().flush();
    assert.equal(state().pending, 0);
    const remote = await state().client().tasks();
    assert.equal(remote.filter((x) => x.title === 'Made ' + name).length, 1);
    assert.equal(remote.find((x) => x.id === changed.id)?.priority, 1);
    assert.ok(!remote.some((x) => x.id === deleted.id && !x.deleted_at));
  });
}

test('a create answered with JSON that is not the saved item is not counted as sent', async (t) => {
  const restore = intercept(t, (env) => (writes(env) ? res(200, '{"ok":true}') : undefined));
  await state().addTask({ title: 'No id in the answer' });
  await state().flush();
  assert.equal(state().pending, 1);
  assert.ok(state().tasks.some((x) => x.title === 'No id in the answer'));
  restore();
  await state().flush();
  assert.equal(state().pending, 0);
});

test('a proxy refusing one change alone lets the user skip it', async (t) => {
  const restore = intercept(t, (env) => (env.body?.includes('Too large') ? res(413, PAGE) : undefined));
  await state().addTask({ title: 'Too large' });
  await state().addTask({ title: 'After the large one' });
  for (let i = 0; i < 3; i++) await state().flush();
  assert.equal(state().stuck?.text, 'Too large');
  assert.equal(state().pending, 2);
  await state().skipStuck();
  assert.equal(state().pending, 0);
  restore();
});

test('OpenTodo refusing the token still signs out, and the queue waits for the same account', async (t) => {
  const restore = intercept(t, (env) => (writes(env) ? refusal(401, 'unauthorized') : undefined));
  await state().addTask({ title: 'Waits for sign-in' });
  await state().flush();
  restore();
  assert.equal(state().token, null);
  assert.equal(state().pending, 1);
  await state().signIn(SERVER, token);
  await state().flush();
  assert.equal(state().pending, 0);
  assert.ok((await state().client().tasks()).some((x) => x.title === 'Waits for sign-in'));
});

test('another server or another account does not get the queued changes', async (t) => {
  for (const [server, user] of [[SERVER.replace('127.0.0.1', 'localhost'), null], [SERVER, 'someone-else']] as const) {
    await state().signIn(SERVER, token);
    const title = 'Not for ' + (user ?? server);
    let restore = intercept(t, (env) => (writes(env) ? res(302) : undefined));
    await state().addTask({ title });
    await state().flush();
    state().signOut();
    assert.equal(state().pending, 1);
    restore();
    restore = intercept(t, (env) => (user && env.url.endsWith('/me') ? res(200, JSON.stringify({ user: { id: user } })) : undefined));
    await state().signIn(server, token);
    await state().flush();
    restore();
    assert.equal(state().pending, 0);
    assert.ok(!(await state().client().tasks()).some((x) => x.title === title));
    state().signOut();
  }
  await state().signIn(SERVER, token);
});

test('a refused change is named, and the message stays until dismissed', async (t) => {
  const renamed = await create('Rename me');
  const removed = await create('Remove me');
  await state().refresh();
  state().set({ toasts: [] });
  const restore = intercept(t, (env) => (writes(env) ? refusal(422) : undefined));
  await state().updateTask(renamed.id, { title: 'Renamed' });
  await state().flush();
  await state().deleteTask(removed.id);
  await state().flush();
  assert.equal(state().pending, 0);
  assert.deepEqual(state().toasts.map((x) => [x.text, x.stays]), [
    ['Couldn’t save “Renamed”: refused here', true],
    ['Couldn’t save “Remove me”: refused here', true],
  ]);
  for (const title of ['One', 'Two', 'Three']) await state().addTask({ title });
  await state().flush();
  assert.deepEqual(state().toasts.map((x) => x.text.split('“')[1].split('”')[0]), ['One', 'Two', 'Three'], 'only the last few stay');
  await state().addProject({ name: 'A list', color: '#64748b', parent_id: null });
  await state().flush();
  assert.equal(state().toasts.at(-1)!.text, 'Couldn’t save “A list”: refused here');
  restore();
  await state().refresh();
  state().set({ toasts: [] });
});

test('a new project keeps its settings, its Back depth and its old id once the server names it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const replaced = t.mock.method(history, 'replaceState', () => {});
  Object.assign(history, { state: { otDepth: 2 } });
  t.after(() => Object.assign(history, { state: undefined }));
  const restore = intercept(t, () => res(302));
  const project = (await state().addProject({ name: 'Named later', color: '#64748b', parent_id: null }))!;
  const tmp = project.id;
  state().go({ kind: 'project', id: tmp });
  state().set({ projectLayout: { ...state().projectLayout, [tmp]: 'board' }, showCompleted: { [tmp]: true } });
  state().setSort('project:' + tmp, { by: 'priority', dir: 'desc' });
  localStorage.setItem('ot.c.p.' + tmp, '1');
  await state().flush();
  restore();
  await state().flush();
  const id = currentId(tmp);
  assert.notEqual(id, tmp);
  assert.deepEqual(state().view, { kind: 'project', id });
  assert.deepEqual(replaced.mock.calls.map((c) => c.arguments), [[{ otDepth: 2 }, '', '#/project/' + id]]);
  assert.equal(state().projectLayout[id], 'board');
  assert.equal(state().showCompleted[id], true);
  assert.deepEqual(state().sortOf('project:' + id), { by: 'priority', dir: 'desc' });
  const prefs = JSON.parse(localStorage.getItem('ot.prefs')!);
  assert.equal(prefs.projectLayout[id], 'board');
  assert.deepEqual(prefs.sortPrefs['project:' + id], { by: 'priority', dir: 'desc' });
  assert.ok(!JSON.stringify(prefs).includes(tmp));
  assert.equal(localStorage.getItem('ot.c.p.' + id), '1');

  // Much later: something still holding the old id, or Back to an address written with it.
  t.mock.timers.tick(60_000);
  assert.equal(currentId(tmp), id);
  useStore.setState({ view: { kind: 'project', id: tmp } });
  assert.deepEqual(state().view, { kind: 'project', id });

  // A screen whose id did not change keeps its address.
  replaced.mock.resetCalls();
  await state().addProject({ name: 'Elsewhere', color: '#64748b', parent_id: null });
  await state().flush();
  assert.equal(replaced.mock.callCount(), 0);
});

test('Undo works long after a new task got its server id', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const made = (await state().addTask({ title: 'Undone late', due: { date: ymd(1) } }))!;
  const undo = (await state().toggleTask(made.id))!;
  await state().flush();
  const id = currentId(made.id);
  assert.ok(task(id)?.completed_at);
  t.mock.timers.tick(60_000);
  await undo();
  await state().flush();
  assert.ok(!task(id)?.completed_at);
  assert.ok(!(await state().client().tasks()).find((x) => x.id === id)?.completed_at);
});

test('an id held since before the server named the item still reaches it, with all it holds', async () => {
  const project = (await state().addProject({ name: 'Held', color: '#64748b', parent_id: null }))!;
  await state().addSection(project.id, 'Held section');
  const section = state().sections.find((x) => x.project_id === project.id)!;
  const parent = (await state().addTask({ title: 'Held parent', project_id: project.id }))!;
  await state().addTask({ title: 'Held child', project_id: project.id, parent_id: parent.id });
  await state().addTask({ title: 'Held in section', project_id: project.id, section_id: section.id });
  await state().addTask({ title: 'Held last', project_id: project.id });
  await state().flush();
  assert.notEqual(currentId(project.id), project.id);
  const titles = () => state().tasks.filter((x) => x.project_id === currentId(project.id)).map((x) => x.title).sort();

  await state().updateProject(project.id, { name: 'Held, renamed' });
  assert.equal(state().projects.find((x) => x.id === currentId(project.id))?.name, 'Held, renamed');
  moveTasksToToday([parent.id]);
  assert.equal(task(currentId(parent.id))?.due?.date, ymd(0));
  await state().deleteTask(parent.id);
  assert.deepEqual(titles(), ['Held in section', 'Held last']);
  await state().deleteSection(section.id);
  assert.deepEqual(titles(), ['Held last']);
  await state().deleteProject(project.id);
  assert.deepEqual(titles(), []);
  await state().flush();
  assert.equal(state().pending, 0);
  assert.ok(!(await state().client().tasks()).some((x) => x.title.startsWith('Held') && !x.deleted_at));
});

test('the server naming one task leaves the other rows as they are', async () => {
  const other = await create('Not touched');
  await state().refresh();
  await state().addTask({ title: 'Named now' });
  const before = task(other.id);
  await state().flush();
  assert.ok(state().tasks.some((x) => x.title === 'Named now' && !x.id.startsWith('tmp:')));
  assert.equal(task(other.id), before);
});

test('a 401 on the live channel is asked about and tried again', async (t) => {
  const native = window.otNative!;
  const saved = { streamOpen: native.streamOpen, streamClose: native.streamClose, onStream: native.onStream };
  let tell: (m: StreamMessage) => void = () => {};
  const opened: string[] = [];
  Object.assign(native, {
    onStream: (cb: typeof tell) => ((tell = cb), () => {}),
    streamOpen: (id: string) => opened.push(id),
    streamClose: () => {},
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let asked = 0;
  let up = 0;
  const stop = startLive(() => state().client().liveRequest('test'), { onUp: () => up++, onCursor() {}, onDown() {}, onUnauthorized: () => asked++ })!;
  try {
    tell({ id: opened[0], type: 'open', status: 401 });
    tell({ id: opened[0], type: 'end' });
    assert.equal(asked, 1);
    t.mock.timers.tick(1_000);
    assert.equal(opened.length, 2);
    tell({ id: opened[1], type: 'open', status: 200 });
    assert.equal(up, 1);
  } finally {
    stop();
    Object.assign(native, saved);
  }
});
