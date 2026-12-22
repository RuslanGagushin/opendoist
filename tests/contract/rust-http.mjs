// The app's request and stream, made by its own code: src-tauri/core in a process of its own (examples/bridge.rs), one JSON message a line.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

const exe = process.platform === 'win32' ? 'bridge.exe' : 'bridge';
const bridge = spawn(resolve(import.meta.dirname, '../../src-tauri/target/debug/examples', exe), { stdio: ['pipe', 'pipe', 'inherit'] });
bridge.on('error', (e) => {
  throw new Error('The HTTP bridge is not built: use npm run test:contract', { cause: e });
});
process.on('exit', () => bridge.kill());

let seq = 0;
const waiting = new Map();
createInterface({ input: bridge.stdout }).on('line', (line) => {
  const m = JSON.parse(line);
  waiting.get(m.id)?.(m);
});
function send(op, env, onMessage) {
  const id = ++seq;
  waiting.set(id, onMessage);
  bridge.stdin.write(JSON.stringify({ id, op, env }) + '\n');
  return id;
}

export const request = (env) =>
  new Promise((ok, fail) => {
    const id = send('request', env, (m) => {
      waiting.delete(id);
      if (m.response) ok(m.response);
      else fail(new Error(m.error));
    });
  });

export function stream(env, onMessage) {
  const id = send('stream', env, ({ message }) => {
    if (message.type === 'end') waiting.delete(id);
    onMessage(message);
  });
  return () => {
    waiting.delete(id);
    bridge.stdin.write(JSON.stringify({ id, op: 'close' }) + '\n');
  };
}
