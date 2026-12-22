import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task } from '../../src/api/types';

test('a saved copy older than the outbox is brought up to date at start', async () => {
  const item = (id: string, title: string) => ({ id, title, priority: 4, labels: [] }) as unknown as Task;
  localStorage.setItem('ot.session', JSON.stringify({ server: 'http://127.0.0.1:1', token: 'x' }));
  localStorage.setItem('ot.cache', JSON.stringify({
    user: { id: 'me' },
    // 'tmp:sent' has reached the server since; its real self comes with the next pull
    tasks: [item('a', 'Old title'), item('b', 'Deleted since'), item('tmp:sent', 'Sent')],
    projects: [], sections: [], labels: [], reminders: [], cursor: 5,
  }));
  localStorage.setItem('ot.outbox', JSON.stringify({ server: 'http://127.0.0.1:1', userId: 'me', idMap: {}, ops: [
    { id: '1', kind: 'patch', coll: 'tasks', target: 'a', body: { title: 'New title' } },
    { id: '2', kind: 'delete', coll: 'tasks', target: 'b' },
    { id: '3', kind: 'create', coll: 'tasks', tmpId: 'tmp:new', key: 'k', body: { title: 'New' }, local: item('tmp:new', 'New') },
  ] }));
  const { useStore } = await import('../../src/store/store');
  assert.deepEqual(useStore.getState().tasks.map((x) => [x.id, x.title]), [['a', 'New title'], ['tmp:new', 'New']]);
  assert.equal(useStore.getState().pending, 3);
});
