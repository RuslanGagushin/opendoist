const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 360,
    minHeight: 500,
    title: 'OpenTodo',
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  // Links open in the system browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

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

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
