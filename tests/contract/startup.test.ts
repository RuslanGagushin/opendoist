import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newKey } from '../../src/api/client';
import type { Task } from '../../src/api/types';
import { SERVER, signedIn } from './helpers';

test('startup with a fresh cache reloads through REST when sync returns 503', async (t) => {
  const client = await signedIn();
  const task = await client.create<Task>('tasks', { title: 'Cached title' }, newKey());
  const head = await client.sync('startup-test', 0, true);
  localStorage.setItem('ot.session', JSON.stringify({ server: SERVER, token: client.token }));
  localStorage.setItem('ot.cache', JSON.stringify({
    tasks: [task],
    projects: [],
    sections: [],
    labels: [],
    cursor: head.cursor,
    fullAt: Date.now(),
  }));
  await client.patch('tasks', task.id, { title: 'Current title' });

  const native = window.otNative!;
  const request = native.request;
  const syncCursors: number[] = [];
  native.request = async (env) => {
    if (new URL(env.url).pathname === '/api/v1/sync') {
      syncCursors.push(JSON.parse(env.body!).cursor);
      return { status: 503, headers: {}, body: '{}' };
    }
    return request(env);
  };
  t.after(() => { native.request = request; });

  const { useStore } = await import('../../src/store/store');
  assert.equal(useStore.getState().tasks.find((item) => item.id === task.id)?.title, 'Cached title');

  await useStore.getState().pull({ onStartup: true });

  assert.equal(syncCursors[0], head.cursor);
  assert.equal(useStore.getState().tasks.find((item) => item.id === task.id)?.title, 'Current title');
  assert.equal(useStore.getState().offline, false);
});
