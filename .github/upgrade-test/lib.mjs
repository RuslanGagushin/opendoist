import { execFileSync, spawn } from 'node:child_process';
import { createPrivateKey } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const root = join(import.meta.dirname, '../..');
export const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
export async function until(what, seconds, check) {
  let last;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(1)) {
    const value = await Promise.resolve().then(check).catch((e) => void (last = e));
    if (value) return console.log('ok:', what), value;
  }
  throw new Error('Not within ' + seconds + ' s: ' + what, { cause: last });
}

/** A real OpenTodo with an account; the address is the one the app is given. */
export async function startServer(address = 'http://127.0.0.1:18080') {
  const proc = spawn(process.env.OPENTODO_BIN, [], { env: { ...process.env, OPENTODO_PORT: '18080', OPENTODO_DATA_DIR: mkdtempSync(join(tmpdir(), 'ot-')) }, stdio: 'ignore' });
  process.on('exit', () => proc.kill());
  const base = 'http://127.0.0.1:18080/api/v1';
  await until('server', 30, async () => (await fetch(base + '/health')).ok);
  const post = async (path, body, headers = {}) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) throw new Error(path + ' ' + r.status + ' ' + text);
    return { json: JSON.parse(text), cookie: r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
  };
  const account = { email: 'a@example.test', name: 'A', password: 'contract-pass-12345' };
  await post('/auth/register', account);
  const login = await post('/auth/login', account);
  const { json: token } = await post('/tokens', { name: 'OpenDoist electron 2026-12-01', scope: 'full' }, { cookie: login.cookie });
  const auth = { authorization: 'Bearer ' + token.secret };
  const tasks = async () => (await (await fetch(base + '/tasks', { headers: auth })).json()).tasks;
  return { post: (p, b) => post(p, b, auth), tasks, uid: login.json.user.id, session: { server: address, token: token.secret } };
}

export function seed(server) {
  writeFileSync(join(import.meta.dirname, 'seed.json'), JSON.stringify({ session: server.session, uid: server.uid }));
  execFileSync('npx', ['--yes', 'electron@45', join(import.meta.dirname, 'seed.cjs')], { stdio: 'inherit', shell: true, timeout: 180_000 });
}

/** Evaluates in a page over the DevTools protocol. */
export async function evaluate(port, expression) {
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, bad) => ((ws.onopen = ok), (ws.onerror = bad)));
  const answer = new Promise((ok) => (ws.onmessage = (m) => ok(JSON.parse(m.data))));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  const { result } = await answer;
  ws.close();
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

/** Signs a file of release/ again, as version 9.0.0. */
export async function signAs9(file) {
  const source = readFileSync(join(root, 'scripts/release.mjs'), 'utf8').replace(/const \[command[\s\S]*$/, 'export { tauriKeys };');
  writeFileSync(join(root, 'scripts/keys.mjs'), source);
  const { tauriKeys } = await import('../../scripts/keys.mjs');
  const keys = tauriKeys(createPrivateKey(Buffer.from(process.env.UPDATE_PRIVATE_KEY, 'base64').toString()));
  const cli = join(root, 'node_modules/@tauri-apps/cli/tauri.js');
  const env = { ...process.env, TAURI_SIGNING_PRIVATE_KEY: keys.secret, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '' };
  execFileSync(process.execPath, [cli, 'signer', 'sign', '--app-version', '9.0.0', join(root, 'release', file)], { env, stdio: 'ignore' });
  return readFileSync(join(root, 'release', file + '.sig'), 'utf8');
}

/** Serves release/ as the update feed. */
export function feed(asked) {
  createServer((req, res) => {
    asked.push(req.url);
    res.end(readFileSync(join(root, 'release', req.url.slice(1))));
  }).listen(18090, '127.0.0.1');
}
