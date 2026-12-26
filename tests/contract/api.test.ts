// The REST and sync calls the client makes (src/api/client.ts), and the answers it relies on.
// A failure here after an OpenTodo upgrade means the server changed something the app uses.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { ApiError, OpenDoistClient, newKey } from '../../src/api/client';
import type { Label, Project, Reminder, Section, Task } from '../../src/api/types';
import { openStream } from '../../src/api/transport';
import { timeWithoutDay } from '../../src/lib/quickadd';
import { EMAIL, PASSWORD, SERVER, orDefault, signedIn, until, ymd } from './helpers';

let c: OpenDoistClient;
let project: Project;

before(async () => {
  c = await signedIn();
  project = await c.create<Project>('projects', { name: 'Contract' }, newKey());
});

test('health answers ok with a version', async () => {
  const h = await new OpenDoistClient(SERVER).health();
  assert.equal(h.status, 'ok');
  assert.equal(typeof h.version, 'string');
});

test('password sign-in mints an API token that /me accepts', async () => {
  const r = await new OpenDoistClient(SERVER).login(EMAIL, PASSWORD);
  assert.ok('token' in r && r.token.length > 10);
  const me = await new OpenDoistClient(SERVER, r.token).me();
  assert.equal(me.user.email, EMAIL);
  assert.equal(typeof me.user.id, 'string');
});

test('a wrong password is refused with a 4xx', async () => {
  await assert.rejects(new OpenDoistClient(SERVER).login(EMAIL, 'wrong-password-123'), (e) => e instanceof ApiError && e.status >= 400 && e.status < 500);
});

test('a revoked or unknown token answers 401 (the app signs out on it)', async () => {
  await assert.rejects(new OpenDoistClient(SERVER, 'ot_not_a_real_token').me(), (e) => e instanceof ApiError && e.status === 401);
});

test('projects, sections and labels: create, list, patch, delete', async () => {
  const p = await c.create<Project>('projects', { name: 'Temp', color: '#ff0000' }, newKey());
  assert.equal(typeof p.id, 'string');
  assert.equal(p.name, 'Temp');
  assert.ok((await c.projects()).some((x) => x.id === p.id));
  assert.equal((await c.patch<Project>('projects', p.id, { name: 'Temp 2' })).name, 'Temp 2');

  const s = await c.create<Section>('sections', { name: 'Col', project_id: p.id }, newKey());
  assert.equal(s.project_id, p.id);
  assert.ok((await c.sections()).some((x) => x.id === s.id));
  assert.equal((await c.patch<Section>('sections', s.id, { name: 'Col 2' })).name, 'Col 2');

  const l = await c.create<Label>('labels', { name: 'contract-label' }, newKey());
  assert.ok((await c.labels()).some((x) => x.id === l.id && x.name === 'contract-label'));

  await c.remove('labels', l.id);
  await c.remove('sections', s.id);
  await c.remove('projects', p.id);
  const live = <T extends { id: string; deleted_at?: number | null }>(xs: T[], id: string) => xs.some((x) => x.id === id && !x.deleted_at);
  assert.ok(!live(await c.labels(), l.id));
  assert.ok(!live(await c.sections(), s.id));
  assert.ok(!live(await c.projects(), p.id));
});

test('a task has the fields and types the app reads', async () => {
  const label = await c.create<Label>('labels', { name: 'shape' }, newKey());
  const t = await c.create<Task>(
    'tasks',
    { title: 'Shape', project_id: project.id, priority: 2, due: { date: ymd(1), time: '09:30' }, deadline: ymd(3), labels: [label.id] },
    newKey(),
  );
  const got = (await c.tasks()).find((x) => x.id === t.id)!;
  assert.ok(got);
  assert.equal(got.title, 'Shape');
  assert.equal(got.project_id, project.id);
  assert.equal(got.priority, 2);
  assert.deepEqual(got.due, { date: ymd(1), time: '09:30' });
  assert.equal(got.deadline, ymd(3));
  assert.deepEqual(got.labels, [label.id]); // label ids, not names
  assert.equal(typeof got.position, 'number');
  assert.equal(typeof got.created_at, 'number'); // unix ms
  assert.equal(orDefault(got.completed_at, null), null);
  assert.equal(orDefault(got.deleted_at, null), null);
  assert.equal(orDefault(got.parent_id, null), null);
  assert.equal(orDefault(got.section_id, null), null);
  assert.equal(orDefault(got.recurrence, null), null);

  const done = await c.patch<Task>('tasks', t.id, { completed_at: Date.now() });
  assert.equal(typeof done.completed_at, 'number');
  const reopened = await c.patch<Task>('tasks', t.id, { completed_at: null });
  assert.equal(orDefault(reopened.completed_at, null), null);
});

test('a create repeated with the same Idempotency-Key makes one task', async () => {
  const key = newKey();
  const a = await c.create<Task>('tasks', { title: 'Once', project_id: project.id }, key);
  const b = await c.create<Task>('tasks', { title: 'Once', project_id: project.id }, key);
  assert.equal(a.id, b.id);
  assert.equal((await c.tasks()).filter((x) => x.id === a.id).length, 1);
});

test('a subtask keeps its parent', async () => {
  const parent = await c.create<Task>('tasks', { title: 'Parent', project_id: project.id }, newKey());
  const kid = await c.create<Task>('tasks', { title: 'Kid', project_id: project.id, parent_id: parent.id }, newKey());
  assert.equal(kid.parent_id, parent.id);
});

test('completing a recurring task moves it to the next date and records the occurrence', async () => {
  const t = await c.create<Task>('tasks', { title: 'Daily', project_id: project.id, due: { date: ymd(0) }, recurrence: 'every day' }, newKey());
  assert.equal(typeof t.recurrence, 'string');
  const after = await c.patch<Task>('tasks', t.id, { completed_at: Date.now() });
  assert.equal(after.due?.date, ymd(1));
  assert.equal(orDefault(after.completed_at, null), null);
  const rec = (await c.tasks()).find((x) => x.series_id === t.id);
  assert.ok(rec, 'an occurrence record with series_id');
  assert.equal(typeof rec!.completed_at, 'number');
  assert.equal(rec!.occurrence_date ?? rec!.due?.date, ymd(0));
});

test('a relative reminder gets its firing time from the server', async () => {
  const t = await c.create<Task>('tasks', { title: 'Remind', project_id: project.id, due: { date: ymd(2), time: '10:00' } }, newKey());
  const r = await c.create<Reminder>('reminders', { task_id: t.id, kind: 'relative', offset_minutes: -30 }, newKey());
  assert.equal(r.task_id, t.id);
  // Compare server instants. Reading local minutes fails in half-hour time zones.
  const atDue = await c.create<Reminder>('reminders', { task_id: t.id, kind: 'relative', offset_minutes: 0 }, newKey());
  const reminders = await c.reminders();
  const listed = reminders.find((x) => x.id === r.id)!;
  const baseline = reminders.find((x) => x.id === atDue.id)!;
  assert.equal(typeof listed.fire_at, 'number');
  assert.equal(typeof baseline.fire_at, 'number');
  assert.equal(baseline.fire_at! - listed.fire_at!, 30 * 60_000);
  await c.remove('reminders', atDue.id);
  await c.remove('reminders', r.id);
});

test('comments: add, list, delete', async () => {
  const t = await c.create<Task>('tasks', { title: 'Talk', project_id: project.id }, newKey());
  const cm = await c.addComment(t.id, 'hello');
  assert.equal(cm.body, 'hello');
  assert.ok((await c.comments(t.id)).some((x) => x.id === cm.id));
  await c.deleteComment(cm.id);
  assert.ok(!(await c.comments(t.id)).some((x) => x.id === cm.id && !x.deleted_at));
});

test('a DELETE of something already gone does not fail', async () => {
  const t = await c.create<Task>('tasks', { title: 'Gone', project_id: project.id }, newKey());
  await c.remove('tasks', t.id);
  await c.remove('tasks', t.id);
  await c.remove('tasks', newKey());
});

test('quick add parses date, time, priority, project, label and recurrence', async () => {
  await c.create<Label>('labels', { name: 'errand' }, newKey());
  const r = await c.parse('Buy milk tomorrow 5pm p1 #Contract @errand every monday');
  assert.equal(r.title, 'Buy milk');
  assert.equal(r.fields.priority, 1);
  assert.equal(r.fields.project_id, project.id);
  assert.equal(r.fields.due?.time, '17:00');
  assert.equal(typeof r.fields.recurrence, 'string');
  assert.ok(r.fields.labels?.some((l) => l.name === 'errand'));
  assert.ok(Array.isArray(r.chips) && r.chips.every((x) => typeof x.start === 'number' && typeof x.end === 'number'));
});

test('quick add: a time without a day is told from a typed day', async () => {
  for (const [line, alone] of [['Call 23:00', true], ['Call at 5pm', true], ['Call noon', true], ['Call at 23:00, then John', true], ["Call at 5 o'clock", true], ['Call tomorrow 23:00', false], ['Call tonight 23:00', false], ['Call every day 23:00', false], ['Call in 2 hours', false]] as const)
    assert.equal(timeWithoutDay(line, await c.parse(line)), alone, line);
});

test('sync: push-only gives the head of the log; a pull after it brings later writes as ops', async () => {
  const device = 'opendoist-contract:' + newKey();
  const head = await c.sync(device, 0, true);
  assert.equal(typeof head.cursor, 'number');
  assert.equal(typeof head.generation, 'string');
  assert.deepEqual(head.ops, []);

  const t = await c.create<Task>('tasks', { title: 'Logged', project_id: project.id }, newKey());
  await c.patch('tasks', t.id, { title: 'Logged 2' });
  const page = await c.sync(device, head.cursor);
  assert.ok(page.cursor > head.cursor);
  assert.equal(page.generation, head.generation);
  const mine = page.ops.filter((o) => o.entity === 'task' && o.entityId === t.id);
  assert.ok(mine.some((o) => o.field === 'created_at'), 'a create carries created_at (the app relies on it to tell new items)');
  const titles = mine.filter((o) => o.field === 'title').sort((a, b) => a.ts - b.ts);
  assert.equal(titles.at(-1)?.value, 'Logged 2');
  for (const o of mine) {
    assert.equal(typeof o.ts, 'number');
    assert.equal(typeof o.device, 'string');
  }

  await c.remove('tasks', t.id);
  const del = await c.sync(device, page.cursor);
  assert.ok(del.ops.some((o) => o.entityId === t.id && o.field === 'deleted_at' && typeof o.value === 'number'));
});

test('the live channel opens and signals a write with the new cursor', async () => {
  const device = 'opendoist-contract:' + newKey();
  let status = 0;
  let text = '';
  const close = openStream(c.liveRequest(device), { onOpen: (s) => (status = s), onText: (x) => (text += x), onEnd: () => {} });
  assert.ok(close, 'this platform can stream');
  try {
    assert.ok(await until(() => status === 200), 'the stream opened');
    await c.create<Task>('tasks', { title: 'Wake', project_id: project.id }, newKey());
    assert.ok(await until(() => /event: ops\ndata: \{"cursor":\d+\}/.test(text.replace(/\r/g, ''))), 'an ops event with a cursor: ' + JSON.stringify(text));
  } finally {
    close!();
  }
});
