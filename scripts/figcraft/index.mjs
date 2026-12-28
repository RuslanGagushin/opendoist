#!/usr/bin/env node
// Moves the app's interface into a FigCraft design file: 24 screens, light and dark, as editable layers.
//
//   npm run figcraft                     writes .cache/figcraft/out/OpenDoist.figcraft
//   npm run figcraft -- path/to/New.figcraft   and copies it there (never over an existing file)
//
// It starts OpenTodo with an empty database and made-up tasks, opens the app in headless Chrome, reads each
// screen's layout and colours in both themes (walk.js), builds the layers through figcraft-cli (build.mjs)
// and compares every frame with a picture of the real screen (compare.mjs).
// Needs Chrome, FigCraft and the server binary `npm run test:contract` builds (or OPENTODO_BIN).
import { spawn } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { API, APP, CAP, FILE, OUT, ROOT, WORK, chromePath, figcraftPath } from './config.mjs';
import { seed } from './seed.mjs';

const target = process.argv[2] && resolve(process.argv[2]);
if (target && existsSync(target)) throw new Error(`${target} exists; give a new name`);
const version = readFileSync(ROOT + '/tests/contract/opentodo-version', 'utf8').trim();
const server = process.env.OPENTODO_BIN ?? join(ROOT, '.cache/opentodo', version, process.platform === 'win32' ? 'opentodo.exe' : 'opentodo');
if (!existsSync(server)) throw new Error('No OpenTodo server: run npm run test:contract once, or set OPENTODO_BIN');
chromePath();
figcraftPath();
for (const url of [API, APP])
  if (
    await fetch(url).then(
      () => true,
      () => false,
    )
  )
    throw new Error(`${url} is already in use`);
for (const dir of [CAP, OUT + '/cap']) mkdirSync(dir, { recursive: true });

const data = mkdtempSync(join(tmpdir(), 'opendoist-figcraft-'));
const services = [];
const start = (cmd, args, options) => services.push(spawn(cmd, args, { stdio: 'ignore', ...options }));
const stop = () => {
  for (const p of services.splice(0)) p.kill();
  rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
};
process.on('exit', stop);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

const up = async (url) => {
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} did not start (are the dependencies installed? npm ci)`);
};
/** Runs one of the steps beside this file; its output is shown when it ends. */
const step = (file, ...args) =>
  new Promise((done, fail) => {
    const p = spawn(process.execPath, [join(import.meta.dirname, file), ...args.map(String)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('exit', (code) => (code ? fail(new Error(`${file} ${args.join(' ')} failed:\n${out}`)) : done(out)));
  });

start(server, [], { env: { ...process.env, OPENTODO_PORT: new URL(API).port, OPENTODO_DATA_DIR: data } });
start(process.execPath, [ROOT + '/node_modules/vite/bin/vite.js', '--port', new URL(APP).port, '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT });
// widget.ts imports a Tauri package: it fails here, by name, when node_modules is behind package.json
await Promise.all([up(API + '/api/v1/health'), up(APP + '/src/lib/widget.ts')]);
writeFileSync(WORK + '/seed.json', JSON.stringify(await seed()));

console.log('Reading the screens');
await Promise.all(
  [
    ['d', 0],
    ['d', 1],
    ['p', 0],
    ['p', 1],
  ].map(([device, shard]) => step('capture.mjs', device, shard, 2)),
);
console.log('Building the layers');
console.log((await step('build.mjs')).trim());
console.log('Comparing with the app (share of pixels that differ, %)');
const report = await Promise.all([0, 1, 2, 3].map((shard) => step('compare.mjs', shard, 4)));
console.log(report.join('').trim().split('\n').sort().join('\n'));
if (target) copyFileSync(FILE, target, constants.COPYFILE_EXCL);
console.log(target ?? FILE);
process.exit(0);
