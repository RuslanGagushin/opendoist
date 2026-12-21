const { app, BrowserWindow, ipcMain, shell, Notification, Tray, Menu, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const http = require('./http.cjs');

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
    // The desktop layout starts at 768 px; under it the app is the phone layout, made for touch.
    minWidth: 768,
    minHeight: 500,
    title: APP_NAME,
    icon: ICON,
    show,
    backgroundColor: '#f5f5f7',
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

ipcMain.handle('ot:request', (_e, env) => http.request(env));

// A response that keeps coming (the server's live channel), passed on as it arrives.
const streams = new Map();
ipcMain.on('ot:stream:open', (e, id, env) => {
  streams.set(
    id,
    http.stream(env, (m) => {
      if (m.type === 'end') streams.delete(id);
      if (!e.sender.isDestroyed()) e.sender.send('ot:stream', { id, ...m });
    }),
  );
});
ipcMain.on('ot:stream:close', (_e, id) => {
  streams.get(id)?.();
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
let active = new Set();
const snoozed = new Map();
const shown = new Map(); // "id@fireAt": shown once, even when the list is sent again
const live = new Set(); // notifications on screen, kept so they are not garbage-collected

ipcMain.on('ot:reminders', (_e, items, ids) => {
  active = new Set(ids);
  for (const id of snoozed.keys()) if (!active.has(id)) snoozed.delete(id);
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
    if (index === 0) send('ot:notify-action', { action: 'done', taskId: r.taskId, occurrence: r.occurrence });
    else snooze(r);
  });
  n.on('close', () => live.delete(n));
  n.show();
}

function snooze(r) {
  if (active.has(r.id)) snoozed.set(r.id, { ...r, fireAt: Date.now() + 10 * 60_000 });
}

function checkReminders() {
  const now = Date.now();
  for (const [key, time] of shown) if (now - time >= LATE_LIMIT) shown.delete(key);
  for (const [id, r] of snoozed) {
    if (r.fireAt > now) continue;
    snoozed.delete(id);
    if (now - r.fireAt < LATE_LIMIT) notify(r);
  }
  for (const r of reminders) {
    const key = r.id + '@' + r.fireAt;
    if (shown.has(key) || r.fireAt > now) continue;
    if (now - r.fireAt >= LATE_LIMIT) continue;
    shown.set(key, r.fireAt);
    notify(r);
  }
}

// ---- updates ----------------------------------------------------------------
//
// Updates come from GitHub Releases. macOS preview builds with an embedded
// update key use a signed ZIP. Windows and Developer ID builds use electron-updater.

const update = {
  status: 'idle', // idle | checking | available | downloading | ready | current | error | unsupported
  currentVersion: app.getVersion(),
  version: null,
  percent: 0,
  error: null,
};
let updaterBound = false;
let macUpdater;
const useSignedArchive = process.platform === 'darwin' &&
  fs.existsSync(path.join(__dirname, 'mac-update-public.pem'));

function setUpdate(patch) {
  Object.assign(update, patch);
  send('ot:update', update);
  return update;
}

function updateSupported() {
  return app.isPackaged && (process.platform === 'win32' || process.platform === 'darwin');
}

function updater() {
  if (useSignedArchive) {
    macUpdater ??= require('./mac-update.cjs').createMacUpdater(app, setUpdate);
    return macUpdater;
  }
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

ipcMain.handle('ot:update:install', async () => {
  if (!updateSupported() || update.status !== 'ready') return;
  quitting = true;
  try {
    await updater().quitAndInstall(false, true);
  } catch (e) {
    quitting = false;
    setUpdate({ status: 'error', error: String(e?.message || e) });
  }
});

function checkForUpdatesOnStart() {
  if (!updateSupported()) return;
  // Not during the first seconds: opening the window matters more than a check.
  setTimeout(async () => {
    try {
      await updater().checkForUpdates();
    } catch (e) {
      setUpdate({ status: 'error', error: String(e?.message || e) });
    }
  }, 20_000);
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
