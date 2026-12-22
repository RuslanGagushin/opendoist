#!/usr/bin/env node
// Contract tests: the client's real API layer and store against a real OpenTodo server.
//
//   npm run test:contract                      the version in tests/contract/opentodo-version
//   OPENTODO_VERSION=latest npm run test:contract   the newest OpenTodo release
//   OPENTODO_BIN=/path/to/opentodo npm run test:contract   a server binary you already have
//   npm run test:contract:rust                 the same through the Tauri app's HTTP (src-tauri/core)
//
// Without OPENTODO_BIN the server is built from source once per version (needs git and Go)
// and kept in .cache/opentodo/<version>. Each run starts it on a free port with an empty
// database in a temporary folder, registers the owner account and removes everything after.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const here = join(root, 'tests/contract');
const REPO = 'https://github.com/OpenTodoApp/OpenTodo';
const exe = process.platform === 'win32' ? 'opentodo.exe' : 'opentodo';

function latestRelease() {
  const out = execFileSync('git', ['ls-remote', '--tags', '--refs', REPO, 'v*'], { encoding: 'utf8' });
  const tags = out
    .split('\n')
    .map((l) => l.split('refs/tags/')[1])
    .filter((t) => t && /^v\d+\.\d+\.\d+$/.test(t));
  const num = (t) => t.slice(1).split('.').map(Number);
  tags.sort((a, b) => {
    const [x, y] = [num(a), num(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return tags.at(-1);
}

function wantedVersion() {
  const version = process.env.OPENTODO_VERSION || readFileSync(join(here, 'opentodo-version'), 'utf8').trim();
  return version === 'latest' ? latestRelease() : version;
}

function serverBinary() {
  if (process.env.OPENTODO_BIN) return { bin: resolve(process.env.OPENTODO_BIN), version: 'given binary' };
  const version = wantedVersion();
  const dir = join(root, '.cache/opentodo', version);
  const bin = join(dir, exe);
  if (!existsSync(bin)) {
    console.log(`Building OpenTodo ${version} (once; kept in ${dir})`);
    rmSync(join(dir, 'src'), { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    execFileSync('git', ['clone', '--quiet', '--depth', '1', '--branch', version, REPO, join(dir, 'src')], { stdio: 'inherit' });
    execFileSync('go', ['build', '-o', bin, './cmd/opentodo'], { cwd: join(dir, 'src'), stdio: 'inherit', env: { ...process.env, CGO_ENABLED: '0' } });
    rmSync(join(dir, 'src'), { recursive: true, force: true });
  }
  return { bin, version };
}

const freePort = () =>
  new Promise((ok, fail) => {
    const s = createServer();
    s.on('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

async function main() {
  const { bin, version } = serverBinary();
  const port = await freePort();
  const data = mkdtempSync(join(tmpdir(), 'opendoist-contract-'));
  const server = `http://127.0.0.1:${port}`;
  const log = [];
  const proc = spawn(bin, [], { env: { ...process.env, OPENTODO_PORT: String(port), OPENTODO_DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.on('data', (d) => log.push(d));
  proc.stderr.on('data', (d) => log.push(d));
  const stop = () => {
    proc.kill();
    rmSync(data, { recursive: true, force: true, maxRetries: 5 });
  };
  process.on('exit', stop);
  try {
    let up = false;
    for (let i = 0; i < 100 && !up; i++) {
      up = await fetch(server + '/api/v1/health').then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 200));
    }
    if (!up) throw new Error('OpenTodo did not start:\n' + Buffer.concat(log).toString());
    const health = await (await fetch(server + '/api/v1/health')).json();
    console.log(`OpenTodo ${version} (reports ${health.version}) at ${server}`);

    // The first account becomes the owner; the tests sign in with it the way the app does.
    const account = { email: 'contract@example.test', name: 'Contract', password: 'contract-pass-12345' };
    const reg = await fetch(server + '/api/v1/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(account) });
    if (!reg.ok) throw new Error('register: ' + reg.status + ' ' + (await reg.text()));

    const out = mkdtempSync(join(tmpdir(), 'opendoist-contract-build-'));
    const files = readdirSync(here).filter((f) => f.endsWith('.test.ts'));
    await build({
      entryPoints: files.map((f) => join(here, f)),
      outdir: out,
      outExtension: { '.js': '.mjs' },
      bundle: true,
      platform: 'node',
      format: 'esm',
      define: { 'import.meta.env.DEV': 'false' },
      logLevel: 'warning',
    });
    const tests = files.map((f) => join(out, f.replace(/\.ts$/, '.mjs')));
    // Force exit: the store's own timers would otherwise keep a finished test file alive for seconds.
    const code = await new Promise((done) => {
      const p = spawn(process.execPath, ['--import', pathToFileURL(join(here, 'setup.mjs')).href, '--test', '--test-force-exit', '--test-concurrency=1', ...tests], {
        stdio: 'inherit',
        env: { ...process.env, OT_SERVER: server, OT_EMAIL: account.email, OT_PASSWORD: account.password, OT_RUST: process.argv.includes('--rust') ? '1' : '' },
      });
      p.on('exit', (c) => done(c ?? 1));
    });
    rmSync(out, { recursive: true, force: true });
    if (code !== 0 && process.env.CONTRACT_SERVER_LOG) console.log(Buffer.concat(log).toString());
    process.exitCode = code;
  } finally {
    stop();
  }
}

// --server-version only prints the version the tests would use: CI keeps the built server under it.
if (process.argv.includes('--server-version')) console.log(wantedVersion());
else
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
