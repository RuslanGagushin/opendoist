import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { createContext, runInContext } from 'node:vm';

test('desktop snoozes survive list replacement, cancel on removal and expire from history', () => {
  const filename = resolve('electron/main.cjs');
  const load = createRequire(filename);
  const ipcMain = Object.assign(new EventEmitter(), { handle() {} });
  const notifications: EventEmitter[] = [];
  class Notification extends EventEmitter {
    static isSupported() { return true; }
    show() { notifications.push(this); }
  }
  const app = { getName: () => 'Test', getVersion: () => '1', requestSingleInstanceLock: () => false, quit() {} };
  const context = createContext({
    __dirname: resolve('electron'), process: { platform: 'darwin', env: {} },
    require: (name: string) => name === 'electron' ? { app, ipcMain, Notification } : load(name),
  });
  runInContext(readFileSync(filename, 'utf8'), context);
  runInContext('Date.now = () => 1000', context);
  const reminder = { id: 'r', taskId: 't', title: 'Call', fireAt: 1000 };
  ipcMain.emit('ot:reminders', {}, [reminder], ['r']);
  notifications[0].emit('action', {}, 1);
  ipcMain.emit('ot:reminders', {}, [], ['r']);
  runInContext('Date.now = () => 601000; checkReminders(); checkReminders()', context);
  assert.equal(notifications.length, 2);
  notifications[1].emit('action', {}, 1);
  ipcMain.emit('ot:reminders', {}, [], []);
  runInContext('Date.now = () => 1201000; checkReminders()', context);
  assert.equal(notifications.length, 2);
  assert.equal(runInContext('shown.size', context), 1);
  assert.equal(runInContext('Date.now = () => 1000 + LATE_LIMIT; checkReminders(); shown.size', context), 0);
});

/** electron/main.cjs with a stand-in for Electron; `ipc` calls its handlers as the app's page would. */
function mainProcess(platform = 'darwin', userData = '') {
  const filename = resolve('electron/main.cjs');
  const load = createRequire(filename);
  const handlers = new Map<string, (...a: unknown[]) => unknown>();
  const ipcMain = Object.assign(new EventEmitter(), { handle: (name: string, f: (...a: unknown[]) => unknown) => handlers.set(name, f) });
  const shown: string[] = [];
  class Notification extends EventEmitter {
    constructor(private o: { title: string }) { super(); }
    static isSupported() { return true; }
    show() { shown.push(this.o.title); }
  }
  const app = { getName: () => 'Test', getVersion: () => '1', getPath: () => userData, requestSingleInstanceLock: () => false, quit() {} };
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s).reverse(),
    decryptString: (b: Buffer) => Buffer.from(b).reverse().toString(),
  };
  const context = createContext({
    __dirname: resolve('electron'), process: { platform, env: {} },
    require: (name: string) => name === 'electron' ? { app, ipcMain, Notification, safeStorage } : load(name),
  });
  runInContext(readFileSync(filename, 'utf8'), context);
  const page = pathToFileURL(resolve('dist/index.html')).href + '#/today';
  return { shown, handlers, ipcMain, page, run: (js: string) => runInContext(js, context) };
}

test('a reminder that comes due between two checks is shown, once, even when the list changes first', () => {
  const { ipcMain, run, shown } = mainProcess();
  const at = (ms: number) => run(`Date.now = () => ${ms}`);
  const list = (...fireAt: number[]) => ipcMain.emit('ot:reminders', {}, fireAt.map((t) => ({ id: 'r' + t, taskId: 't', title: 'r' + t, fireAt: t })), fireAt.map((t) => 'r' + t));
  at(1000);
  list(500, 2000, 3000); // 500 was already past when first seen
  assert.deepEqual(shown, []);
  at(2500);
  list(2000, 3000);
  list(2000, 3000);
  assert.deepEqual(shown, ['r2000']);
  at(3500);
  list(); // completed or moved meanwhile: no longer wanted
  run('checkReminders()');
  assert.deepEqual(shown, ['r2000']);
});

test('the bridge answers only the app\'s own page', () => {
  const { handlers, page } = mainProcess();
  const request = (url?: string) => () => handlers.get('ot:request')!({ senderFrame: { url } }, { url: 'http://127.0.0.1:1/', method: 'GET', headers: {} });
  for (const url of ['https://example.com/', 'file:///tmp/index.html', page.replace('#', '.evil#'), undefined]) assert.throws(request(url), /forbidden/);
  const own = request(page)() as Promise<unknown>;
  return assert.rejects(own, /fetch failed/); // let through; nothing listens there
});

test('the session is encrypted on Windows, left to the page elsewhere, and unreadable data means signed out', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'opendoist-session-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const value = JSON.stringify({ server: 'https://todo.example', token: 'ot_secret' });
  const ask = (p: ReturnType<typeof mainProcess>, name: string, ...args: unknown[]) => {
    const e = { senderFrame: { url: p.page }, returnValue: undefined as unknown };
    p.ipcMain.emit(name, e, ...args);
    return e.returnValue;
  };
  const windows = mainProcess('win32', dir);
  assert.equal(ask(windows, 'ot:session:load'), null);
  assert.equal(ask(windows, 'ot:session:save', value), true);
  assert.ok(!readFileSync(join(dir, 'session.bin'), 'utf8').includes('ot_secret'));
  assert.equal(ask(mainProcess('win32', dir), 'ot:session:load'), value);
  assert.equal(ask(mainProcess('darwin', dir), 'ot:session:save', value), false);
  assert.equal(ask(windows, 'ot:session:save', null), true);
  assert.equal(ask(windows, 'ot:session:load'), null);
});
