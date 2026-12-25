import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initWidget } from '../../src/lib/widget';
import { useStore } from '../../src/store/store';
import { task } from './helpers';

test('completions made on the widget are taken in when the app comes back and when the widget is through', async () => {
  const w = window as unknown as Record<string, any>;
  w.otNative.platform = 'android';
  const callbacks = new Map<number, (raw: unknown) => void>();
  const listeners = new Map<string, { id: number; index: number }>();
  let queue: { id: string }[] = [];
  const finished: { id: string; saved: boolean }[] = [];
  w.__TAURI_INTERNALS__ = {
    transformCallback(cb: (raw: unknown) => void) {
      callbacks.set(callbacks.size + 1, cb);
      return callbacks.size;
    },
    async invoke(command: string, args: any) {
      if (command.endsWith('|register_listener')) listeners.set(args.event, { id: args.handler.id, index: 0 });
      if (command === 'plugin:opendoist|get_launch_action') return {};
      if (command === 'plugin:opendoist|claim_pending_completions') return { items: queue.splice(0) };
      if (command === 'plugin:opendoist|finish_completion') {
        finished.push(args);
        if (!args.saved) queue.push({ id: args.id }); // stays pending
      }
    },
  };
  const settle = () => new Promise((r) => setTimeout(r, 20));
  const emit = async (event: string) => {
    const l = listeners.get(event);
    assert.ok(l, event + ' is listened to');
    callbacks.get(l.id)!({ index: l.index++, message: {} });
    await settle();
  };
  const done = (id: string) => !!useStore.getState().tasks.find((x) => x.id === id)?.completed_at;

  let pulls = 0;
  let arriving: ReturnType<typeof task>[] = [];
  useStore.setState({
    server: 'https://todo.example', token: 'ot_x', loaded: true,
    tasks: [task({ id: 'a' }), task({ id: 'b' })],
    pull: async () => {
      pulls++;
      await new Promise((r) => setTimeout(r, 5));
      useStore.setState((s) => ({ tasks: [...s.tasks, ...arriving.splice(0)] }));
    },
  });
  initWidget();
  await settle();

  queue = [{ id: 'a' }];
  await emit('resume'); // no visibilitychange: Android's WebView does not reliably send one
  assert.ok(done('a'));

  // Still being sent when the app came back: nothing to take in yet, the widget reports later.
  await emit('resume');
  assert.ok(!done('b'));
  queue = [{ id: 'b' }];
  pulls = 0;
  await emit('completions');
  assert.ok(done('b'));
  assert.equal(pulls, 1, 'what the widget did send is read from the server');
  assert.deepEqual(finished.map((x) => [x.id, x.saved]), [['a', true], ['b', true]]);

  // A task made on another device: the widget has it already, this copy only after the pull.
  for (const [id, event] of [['c', 'resume'], ['d', 'completions']]) {
    queue = [{ id }];
    arriving = [task({ id })];
    await emit(event);
    assert.ok(done(id), id + ' after ' + event);
  }
});
