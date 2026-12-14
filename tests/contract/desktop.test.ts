import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { test } from 'node:test';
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
