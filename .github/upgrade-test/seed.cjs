// Run by Electron: leaves a profile like the one 0.11.15 has.
const { app, BrowserWindow, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setName('OpenDoist');
const { session, uid } = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
app.whenReady().then(async () => {
  const now = Date.now();
  const local = { id: 'tmp:old-1', title: 'From the outbox', priority: 4, position: now, created_at: now, labels: [], due: null, project_id: null, parent_id: null, recurrence: null, completed_at: null, deleted_at: null };
  const outbox = { server: session.server, userId: uid, ops: [{ id: 'x1', kind: 'create', coll: 'tasks', tmpId: local.id, key: 'old-key-1', body: { title: local.title }, local }], idMap: {} };
  const keep = { 'ot.outbox': JSON.stringify(outbox), 'ot.prefs': '{"theme":"dark"}' };
  const dir = app.getPath('userData');
  if (process.platform === 'win32') fs.writeFileSync(path.join(dir, 'session.bin'), safeStorage.encryptString(JSON.stringify(session)));
  else keep['ot.session'] = JSON.stringify(session);
  fs.writeFileSync(path.join(dir, 'settings.json'), '{"background":false}');
  fs.writeFileSync(path.join(__dirname, 'page.html'), '<!doctype html>');
  const w = new BrowserWindow({ show: false });
  await w.loadFile(path.join(__dirname, 'page.html'));
  await w.webContents.executeJavaScript(`localStorage.clear(); Object.entries(${JSON.stringify(keep)}).forEach(([k, v]) => localStorage.setItem(k, v))`);
  w.webContents.session.flushStorageData();
  setTimeout(() => app.quit(), 2000);
});
