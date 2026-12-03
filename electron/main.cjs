const { app, BrowserWindow, ipcMain, shell, Notification, Tray, Menu, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const APP_ID = 'app.opendoist.client';
const APP_NAME = app.getName();
const ICON = path.join(__dirname, 'icon.png');

let win = null;
let tray = null;
let quitting = false;

// ---- settings kept next to the app's data -----------------------------------

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function readSettings() {
  try {
    return { background: true, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {
    return { background: true };
  }
}
function writeSettings(s) {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(s));
  } catch {}
}
let settings = { background: true };

// ---- window and tray --------------------------------------------------------

function createWindow(show = true) {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 360,
    minHeight: 500,
    title: APP_NAME,
    icon: ICON,
    show,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // Reminders and syncing keep working while the window is hidden in the tray.
      backgroundThrottling: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  // Links open in the system browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Closing hides to the tray (when allowed), so reminders still arrive.
  win.on('close', (e) => {
    if (!quitting && (settings.background || process.platform === 'darwin')) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => (win = null));
}

function showWindow() {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray() {
  if (process.platform === 'darwin') return; // the Dock icon does this job on macOS
  const image = nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });
  tray = new Tray(image);
  tray.setToolTip(APP_NAME);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Open ${APP_NAME}`, click: showWindow },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on('click', showWindow);
}

// ---- HTTP for the renderer --------------------------------------------------

// HTTP from the main process: no CORS, no Origin header, redirects not followed
// (so the bearer token never travels to another host).
// Node's fetch, not Electron's net.fetch: net.fetch goes through Chromium, which adds
// Sec-Fetch-Site, and the server then refuses the session-cookie write that mints the
// API token at sign-in (403 bad_origin).
ipcMain.handle('ot:request', async (_e, env) => {
  const r = await fetch(env.url, {
    method: env.method,
    headers: env.headers,
    body: env.body ?? undefined,
    redirect: 'manual',
  });
  const headers = {};
  r.headers.forEach((v, k) => (headers[k] = v));
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (sc.length) headers['set-cookie'] = sc.join('\n');
  return { status: r.status, headers, body: await r.text() };
});

// A response that keeps coming (the server's live channel, text/event-stream): the main
// process reads it like ot:request and passes the text on as it arrives.
const streams = new Map();
ipcMain.on('ot:stream:open', async (e, id, env) => {
  const ac = new AbortController();
  streams.set(id, ac);
  const send = (m) => {
    if (!e.sender.isDestroyed()) e.sender.send('ot:stream', { id, ...m });
  };
  try {
    const r = await fetch(env.url, {
      method: env.method,
      headers: env.headers,
      body: env.body ?? undefined,
      redirect: 'manual',
      signal: ac.signal,
    });
    send({ type: 'open', status: r.status });
    if (r.status === 200 && r.body) {
      const dec = new TextDecoder();
      for await (const chunk of r.body) send({ type: 'text', text: dec.decode(chunk, { stream: true }) });
    } else ac.abort();
    send({ type: 'end' });
  } catch (err) {
    send({ type: 'end', error: String(err && err.message ? err.message : err) });
  } finally {
    streams.delete(id);
  }
});
ipcMain.on('ot:stream:close', (_e, id) => {
  streams.get(id)?.abort();
  streams.delete(id);
});

// ---- settings for the renderer ----------------------------------------------

ipcMain.handle('ot:settings', () => ({
  background: settings.background,
  openAtLogin: app.getLoginItemSettings().openAtLogin,
  notifications: Notification.isSupported(),
  platform: process.platform,
}));
ipcMain.handle('ot:settings:set', (_e, patch) => {
  if (typeof patch.background === 'boolean') {
    settings.background = patch.background;
    writeSettings(settings);
  }
  if (typeof patch.openAtLogin === 'boolean') {
    // Started at login, the app goes straight to the tray.
    app.setLoginItemSettings({ openAtLogin: patch.openAtLogin, openAsHidden: true, args: ['--hidden'] });
  }
  return true;
});

// ---- reminders --------------------------------------------------------------
//
// The renderer sends the reminders of the next days ({id, taskId, title, fireAt});
// the main process shows each as a system notification when its time comes, even
// with the window hidden. A reminder missed while the computer slept is shown on
// wake if it is less than six hours late.

const LATE_LIMIT = 6 * 3600_000;
let reminders = [];
const shown = new Set(); // "id@fireAt": shown once, even when the list is sent again
const live = new Set(); // notifications on screen, kept so they are not garbage-collected

ipcMain.on('ot:reminders', (_e, items) => {
  reminders = Array.isArray(items) ? items : [];
  debug('reminders', reminders.length, reminders.map((r) => r.title + ' @ ' + new Date(r.fireAt).toLocaleTimeString()).join('; '));
  checkReminders();
});

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

const debug = (...a) => process.env.OT_DEBUG && console.log('[opendoist]', ...a);

function notify(r) {
  debug('notify', r.id, r.title, Notification.isSupported());
  if (!Notification.isSupported()) return;
  const mac = process.platform === 'darwin';
  const n = new Notification({
    title: r.title,
    body: `${new Date(r.fireAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${APP_NAME}`,
    silent: false,
    // Buttons are shown by macOS; Windows toasts from a desktop app take a click only.
    actions: mac
      ? [
          { type: 'button', text: 'Done' },
          { type: 'button', text: 'Snooze 10 min' },
        ]
      : [],
  });
  live.add(n);
  n.on('click', () => {
    showWindow();
    send('ot:notify-action', { action: 'open', taskId: r.taskId });
  });
  n.on('action', (_e, index) => {
    if (index === 0) send('ot:notify-action', { action: 'done', taskId: r.taskId });
    else snooze(r);
  });
  n.on('close', () => live.delete(n));
  n.show();
}

function snooze(r) {
  const again = { ...r, id: r.id + ':snooze', fireAt: Date.now() + 10 * 60_000 };
  reminders.push(again);
}

function checkReminders() {
  const now = Date.now();
  for (const r of reminders) {
    const key = r.id + '@' + r.fireAt;
    if (shown.has(key) || r.fireAt > now) continue;
    shown.add(key);
    if (now - r.fireAt < LATE_LIMIT) notify(r);
  }
}

// ---- updates ----------------------------------------------------------------
//
// Updates come from the project's GitHub releases: electron-builder writes
// latest.yml (Windows) and latest-mac.yml (macOS) next to the installers, and the
// updater compares their version with the running app. Downloading and restarting
// are separate steps, so the user decides when to spend the traffic and when to
// close the app. Only the installed app can update itself; a browser or a dev run
// reports "unsupported".

const update = {
  status: 'idle', // idle | checking | available | downloading | ready | current | error | unsupported
  currentVersion: app.getVersion(),
  version: null,
  percent: 0,
  error: null,
};
let updaterBound = false;

function setUpdate(patch) {
  Object.assign(update, patch);
  send('ot:update', update);
  return update;
}

function updateSupported() {
  return app.isPackaged && (process.platform === 'win32' || process.platform === 'darwin');
}

function updater() {
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = false;
  // An update fetched but not installed restarts into the new version on the next quit.
  autoUpdater.autoInstallOnAppQuit = true;
  if (!updaterBound) {
    updaterBound = true;
    autoUpdater.on('checking-for-update', () => setUpdate({ status: 'checking', error: null }));
    autoUpdater.on('update-available', (info) => setUpdate({ status: 'available', version: info.version, percent: 0, error: null }));
    autoUpdater.on('update-not-available', () => setUpdate({ status: 'current', percent: 0, error: null }));
    autoUpdater.on('download-progress', (p) => setUpdate({ status: 'downloading', percent: Math.round(p.percent) }));
    autoUpdater.on('update-downloaded', (info) => setUpdate({ status: 'ready', version: info.version, percent: 100 }));
    autoUpdater.on('error', (e) => setUpdate({ status: 'error', error: String(e?.message || e) }));
  }
  return autoUpdater;
}

ipcMain.handle('ot:update:state', () => (updateSupported() ? update : setUpdate({ status: 'unsupported' })));

ipcMain.handle('ot:update:check', async () => {
  if (!updateSupported()) return setUpdate({ status: 'unsupported' });
  try {
    await updater().checkForUpdates();
  } catch (e) {
    setUpdate({ status: 'error', error: String(e?.message || e) });
  }
  return update;
});

ipcMain.handle('ot:update:download', async () => {
  if (!updateSupported()) return;
  try {
    await updater().downloadUpdate();
  } catch (e) {
    setUpdate({ status: 'error', error: String(e?.message || e) });
  }
});

ipcMain.handle('ot:update:install', () => {
  if (!updateSupported()) return;
  quitting = true;
  updater().quitAndInstall(false, true);
});

function checkForUpdatesOnStart() {
  if (!updateSupported()) return;
  // Not during the first seconds: opening the window matters more than a check.
  setTimeout(() => updater().checkForUpdates().catch((e) => debug('update check failed', e)), 20_000);
}

// ---- start ------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  if (process.platform === 'win32') app.setAppUserModelId(APP_ID); // needed for Windows notifications

  app.whenReady().then(() => {
    settings = readSettings();
    const hidden = process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAsHidden;
    createWindow(!hidden);
    createTray();
    setInterval(checkReminders, 15_000);
    checkForUpdatesOnStart();
    app.on('activate', showWindow);
  });
  app.on('before-quit', () => (quitting = true));
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !settings.background) app.quit();
  });
}
