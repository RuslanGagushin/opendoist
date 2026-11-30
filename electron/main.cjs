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
    app.on('activate', showWindow);
  });
  app.on('before-quit', () => (quitting = true));
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !settings.background) app.quit();
  });
}
