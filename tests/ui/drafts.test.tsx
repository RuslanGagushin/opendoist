import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import type { Task } from '../../src/api/types';
import { TaskDetail } from '../../src/components/TaskDetail';
import { useStore } from '../../src/store/store';
import { $, render, task, type } from './helpers';

let named: (id: string) => void;
useStore.setState({
  token: 'x',
  client: (() => ({
    // The server names a new task when the test says so.
    create: (_coll: string, body: object) => new Promise<Task>((done) => (named = (id) => done(task({ ...body, id })))),
    patch: () => new Promise(() => {}),
    comments: () => Promise.reject(new Error('offline')),
  })) as never,
});

const saved: [string, Partial<Task>][] = [];
const { updateTask } = useStore.getState();
useStore.setState({
  updateTask: (id, patch) => {
    saved.push([id, patch]);
    return updateTask(id, patch);
  },
});

const set = (s: Parameters<typeof useStore.setState>[0]) => act(async () => useStore.setState(s));
async function open(id = 'a') {
  await set({ tasks: [task({ id: 'a' }), task({ id: 'b', title: 'Other' })], detailTaskId: id });
  saved.length = 0;
  return render(<TaskDetail />);
}

// First in the file: the outbox is still empty, so the create is sent at once.
test('a new task keeps what is typed when the server names it', async () => {
  await set({ tasks: [], detailTaskId: null });
  await act(async () => void (await useStore.getState().addTask({ title: 'New' })));
  await set({ detailTaskId: useStore.getState().tasks[0].id });
  saved.length = 0;
  const remove = render(<TaskDetail />);
  type('.tdesc', 'Written early');
  await act(async () => named('real'));
  assert.equal(useStore.getState().detailTaskId, 'real');
  assert.equal(saved.length, 0);
  await set({ detailTaskId: null });
  assert.deepEqual(saved, [['real', { description: 'Written early' }]]);
  remove();
});

test('typed text is saved once, to its own task, however the panel goes', async () => {
  let remove = await open();
  type('.ttitle', 'Typed title');
  await act(async () => useStore.getState().go({ kind: 'today' })); // back and go() give no blur
  assert.deepEqual(saved, [['a', { title: 'Typed title' }]]);
  remove();
  assert.equal(saved.length, 1);

  remove = await open();
  type('.tdesc', 'Typed text');
  await set({ detailTaskId: 'b' });
  assert.deepEqual(saved, [['a', { description: 'Typed text' }]]);
  assert.equal($<HTMLTextAreaElement>('.tdesc')!.value, '');
  type('.ttitle', 'Other, typed');
  remove(); // unmounted while open
  assert.deepEqual(saved[1], ['b', { title: 'Other, typed' }]);
  assert.equal(saved.length, 2);

  remove = await open();
  type('.ttitle', 'Blurred');
  await act(async () => void $('.ttitle')!.dispatchEvent(new window.Event('focusout', { bubbles: true })));
  await set({ detailTaskId: null });
  assert.deepEqual(saved, [['a', { title: 'Blurred' }]]);
  remove();
});

test('comments that did not load are not shown as none', async () => {
  const remove = await open();
  await act(async () => {}); // the failed request answers
  assert.match($('p[role="alert"]')?.textContent ?? '', /load comments/);
  remove();
});
