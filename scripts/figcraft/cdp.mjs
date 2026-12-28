// Headless Chrome over the DevTools protocol, with a profile of its own.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromePath } from './config.mjs';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function chrome(port = 9333) {
  const dir = mkdtempSync(join(tmpdir(), 'opendoist-chrome-'));
  const p = spawn(
    chromePath(),
    ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + dir, '--no-first-run', '--hide-scrollbars', '--lang=en-US', 'about:blank'],
    { stdio: 'ignore' },
  );
  let t;
  for (let i = 0; i < 60; i++) {
    try {
      t = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((x) => x.type === 'page');
      if (t) break;
    } catch {}
    await sleep(200);
  }
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const w = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      w.get(m.id)(m);
      w.delete(m.id);
    } else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description?.slice(0, 300));
  };
  const send = (method, params = {}) =>
    new Promise((r, j) => {
      const i = ++id;
      w.set(i, (m) => (m.error ? j(new Error(method + JSON.stringify(m.error))) : r(m.result)));
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    send,
    ev,
    kill: async () => {
      const gone = new Promise((r) => p.once('exit', r));
      await Promise.race([send('Browser.close').catch(() => {}), sleep(2000)]);
      await Promise.race([gone, sleep(3000)]);
      p.kill();
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch {
        /* Chrome still holds a file: the system clears its own temp folder */
      }
    },
  };
}
