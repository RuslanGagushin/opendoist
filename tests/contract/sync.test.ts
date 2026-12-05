// The store's sync (src/store/store.ts) against a real server: changes made elsewhere arrive
// through the op log and the live channel, the outbox stays on top, and the result always
// equals a full reload. "Elsewhere" is a second client writing through REST.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { OpenDoistClient, newKey } from '../../src/api/client';
import type { Label, Project, Section, Task } from '../../src/api/types';
import { startLive } from '../../src/lib/live';
import { deviceId, useStore } from '../../src/store/store';
import { SERVER, orDefault, signedIn, until, ymd } from './helpers';

const S = () => useStore.getState();
const task = (id: string) => S().tasks.find((x) => x.id === id);
let other: OpenDoistClient; // the other device
let project: Project;

/** What a person sees, in an order that does not depend on how it arrived. */
const snapshot = () =>
  JSON.stringify({
    tasks: S().tasks.map((x) => [x.id, x.title, x.priority, x.due ?? null, x.completed_at ?? null, x.project_id ?? null, x.section_id ?? null, x.labels ?? []]).sort(),
    projects: S().projects.map((x) => [x.id, x.name]).sort(),
    sections: S().sections.map((x) => [x.id, x.name]).sort(),
    labels: S().labels.map((x) => [x.id, x.name]).sort(),
    reminders: S().reminders.map((x) => [x.id, x.fire_at]).sort(),
  });

/** After pulls, the lists must be what a full reload gives. */
async function assertSameAsFullReload() {
  const pulled = snapshot();
  await S().refresh();
  assert.equal(pulled, snapshot());
}

/** Count the requests a call makes. */
async function requests(fn: () => Promise<void>): Promise<string[]> {
  const native = window.otNative!;
  const seen: string[] = [];
  const req = native.request;
  native.request = (env) => (seen.push(env.method + ' ' + env.url.replace(SERVER, '')), req(env));
  try {
    await fn();
  } finally {
    native.request = req;
  }
  return seen;
}

before(async () => {
  other = await signedIn();
  const me = await signedIn();
  await S().signIn(SERVER, me.token!);
  project = await other.create<Project>('projects', { name: 'Sync' }, newKey());
  await S().refresh();
});

after(() => S().signOut());

test('a pull is one sync request, not a download of every list', async () => {
  const seen = await requests(() => S().pull());
  assert.deepEqual(seen, ['POST /api/v1/sync']);
});

test('a task created elsewhere arrives with the same fields as REST gives', async () => {
  const t = await other.create<Task>('tasks', { title: 'From afar', project_id: project.id, priority: 2, due: { date: ymd(3), time: '08:00' } }, newKey());
  await S().pull();
  const got = task(t.id)!;
  assert.ok(got);
  const rest = (await other.tasks()).find((x) => x.id === t.id)!;
  for (const k of ['title', 'project_id', 'priority', 'due', 'position', 'created_at'] as const) assert.deepEqual(got[k], rest[k], k);
  assert.deepEqual(got.labels, orDefault(rest.labels, [])); // REST leaves out fields at their default
});

test('rename, complete, delete and restore elsewhere all arrive', async () => {
  const t = await other.create<Task>('tasks', { title: 'Life', project_id: project.id }, newKey());
  await S().pull();
  await other.patch('tasks', t.id, { title: 'Life renamed' });
  await S().pull();
  assert.equal(task(t.id)?.title, 'Life renamed');
  await other.patch('tasks', t.id, { completed_at: Date.now() });
  await S().pull();
  assert.equal(typeof task(t.id)?.completed_at, 'number');
  await other.remove('tasks', t.id);
  await S().pull();
  assert.equal(task(t.id), undefined);
  await other.patch('tasks', t.id, { deleted_at: null }); // restore from the Trash
  await S().pull();
  assert.equal(task(t.id)?.title, 'Life renamed', 'a restored task comes back whole');
});

test('projects, sections and labels changed elsewhere arrive', async () => {
  const s = await other.create<Section>('sections', { name: 'Doing', project_id: project.id }, newKey());
  const l = await other.create<Label>('labels', { name: 'sync-label' }, newKey());
  await other.patch('projects', project.id, { name: 'Sync renamed' });
  await S().pull();
  assert.ok(S().sections.some((x) => x.id === s.id && x.name === 'Doing'));
  assert.ok(S().labels.some((x) => x.id === l.id));
  assert.equal(S().projects.find((x) => x.id === project.id)?.name, 'Sync renamed');
  await other.remove('sections', s.id);
  await S().pull();
  assert.ok(!S().sections.some((x) => x.id === s.id));
});

test('a recurring task completed elsewhere moves on, and its occurrence record arrives', async () => {
  const t = await other.create<Task>('tasks', { title: 'Each day', project_id: project.id, due: { date: ymd(0) }, recurrence: 'every day' }, newKey());
  await S().pull();
  await other.patch('tasks', t.id, { completed_at: Date.now() });
  await S().pull();
  assert.equal(task(t.id)?.due?.date, ymd(1));
  assert.ok(S().tasks.some((x) => x.series_id === t.id && x.completed_at));
});

test('a local change still waiting to be sent stays on top of changes from elsewhere, to the same field too', async () => {
  const t = await other.create<Task>('tasks', { title: 'Both', project_id: project.id }, newKey());
  await S().pull();
  const native = window.otNative!;
  const req = native.request;
  // This device is offline for its own writes; the other device is not.
  const mine = 'Bearer ' + S().token;
  native.request = (env) => (env.method === 'PATCH' && env.headers.authorization === mine ? Promise.reject(new Error('offline')) : req(env));
  try {
    await S().updateTask(t.id, { priority: 1 });
    assert.ok(await until(() => S().pending > 0));
    await other.patch('tasks', t.id, { title: 'Both, renamed elsewhere', priority: 3 });
    await S().pull();
    assert.equal(task(t.id)?.title, 'Both, renamed elsewhere');
    assert.equal(task(t.id)?.priority, 1, 'the waiting local value is shown, not the one from elsewhere');
  } finally {
    native.request = req;
  }
  await S().flush();
  await S().pull();
  assert.equal(S().pending, 0);
  const server = (await other.tasks()).find((x) => x.id === t.id)!;
  assert.equal(server.priority, 1);
  assert.equal(server.title, 'Both, renamed elsewhere');
});

test('a task created here appears once after its own writes come back from the log', async () => {
  const title = 'Made here ' + newKey();
  await S().addTask({ title, project_id: project.id });
  assert.ok(await until(() => S().pending === 0));
  await S().pull();
  assert.equal(S().tasks.filter((x) => x.title === title).length, 1);
  assert.ok(!S().tasks.some((x) => x.id.startsWith('tmp:')));
});

test('after all of the above, the lists equal a full reload', assertSameAsFullReload);

test('the live channel wakes this device, and the change arrives without polling', async () => {
  let up = false;
  const stop = startLive(() => S().client().liveRequest(deviceId()), {
    onUp: () => (up = true),
    onCursor: () => void S().pull(),
    onDown: () => {},
    onUnauthorized: () => {},
  });
  assert.ok(stop, 'the channel can open here');
  try {
    assert.ok(await until(() => up), 'connected');
    const t = await other.create<Task>('tasks', { title: 'Live', project_id: project.id }, newKey());
    assert.ok(await until(() => task(t.id)), 'arrived through the live channel');
  } finally {
    stop!();
  }
  await assertSameAsFullReload();
});
